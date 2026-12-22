"""Windows audio routing and control for the BandFOSS/Demucs worker."""
import json
import hashlib
from pathlib import Path
from contextlib import ExitStack
import sys
import threading
import time
import warnings
import winreg

WINDOW_SECONDS = 4
PLAYBACK_RESERVE_SECONDS = 2.5
PLAYBACK_BLOCK = 2048
DEVICE_BUFFER = 4096
MODELS = {
    "base": ("5c90dfd2-34c22ccb.th", "34c22ccb381c6f9fdbf324f04e1e2fe21aaaf293f5ded163a162697ff9a02ddd"),
    "drums": ("f7e0c4bc-ba3fe64a.th", "ba3fe64ae8ef66ac9a4857222ce48efbdc5eb3ad375cb79dd13debee5aaa4066"),
    "bass": ("d12395a8-e57c48e6.th", "e57c48e6b0e38af4f7118d7bd08c49f0a0c0edf7d09143bdd902ea0d237303e6"),
}


def send(**message):
    print(json.dumps(message), flush=True)


class PlaybackClock:
    """Correct small rate differences between the capture and output devices."""

    def __init__(self, target):
        self.target = target
        self.average = float(target)
        self.carry = 0.0

    def frames_to_read(self, available):
        self.average += (available - self.average) * .01
        correction = max(-.003, min(.003, (self.average - self.target) / (5 * self.target)))
        self.carry += PLAYBACK_BLOCK * correction
        whole = int(self.carry)
        self.carry -= whole
        return PLAYBACK_BLOCK + whole


def fit_playback_block(output):
    import numpy as np
    if len(output) == PLAYBACK_BLOCK:
        return output
    original = np.arange(len(output))
    resampled = np.linspace(0, len(output) - 1, PLAYBACK_BLOCK)
    return np.column_stack([np.interp(resampled, original, channel) for channel in output.T]).astype(np.float32)


def write_playback(player, output, stopping, ffi):
    """Commit exactly the number of frames copied into each WASAPI packet."""
    offset = 0
    while offset < len(output) and not stopping.is_set():
        count = min(len(output) - offset, player._render_available_frames())
        if count <= 0:
            time.sleep(.001)
            continue
        data = output[offset:offset + count].tobytes()
        buffer = player._render_buffer(count)
        ffi.memmove(buffer[0], data, len(data))
        player._render_release(count)
        offset += count


def endpoints(soundcard):
    from soundcard.mediafoundation import _Device, _Speaker
    speakers = {speaker.id: speaker for speaker in soundcard.all_speakers()}
    path = r"SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render"
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, path) as render:
        for index in range(winreg.QueryInfoKey(render)[0]):
            guid = winreg.EnumKey(render, index)
            endpoint = "{0.0.0.00000000}." + guid
            if endpoint in speakers:
                continue
            try:
                with winreg.OpenKey(render, guid) as key:
                    state, _ = winreg.QueryValueEx(key, "DeviceState")
                    if not state & 1:
                        continue
                speaker = _Speaker(_Device(endpoint))
                if "voicemeeter" in speaker.name.lower():
                    speakers[endpoint] = speaker
            except (OSError, RuntimeError):
                continue
    return speakers


def load_separator():
    import numpy as np
    import torch
    from fractions import Fraction
    from bandfoss.engine.separator import Separator
    from demucs.htdemucs import HTDemucs
    from demucs.states import load_model

    def load_checkpoint(name):
        filename, checksum = MODELS[name]
        checkpoint = Path(torch.hub.get_dir()) / "checkpoints" / filename
        if not checkpoint.is_file():
            raise ValueError(f"The {name} model is missing. Run npm run setup:live-stems.")
        with checkpoint.open("rb") as model:
            if hashlib.file_digest(model, "sha256").hexdigest() != checksum:
                raise ValueError(f"The {name} model checksum did not match.")
            model.seek(0)
            with torch.serialization.safe_globals([
                HTDemucs, Fraction, np.dtype, (np._core.multiarray.scalar, "numpy.core.multiarray.scalar"),
                np.dtypes.Float64DType, np.dtypes.Float32DType,
            ]):
                return load_model(torch.load(model, map_location="cpu", weights_only=True))

    class LocalSeparator(Separator):
        def __init__(self, name, device):
            self._torch = torch
            self.device = device
            self.model = load_checkpoint(name).to(self.device).eval()
            self.sources = list(self.model.sources)
            self.model_name = name

    class StemSeparator(LocalSeparator):
        def __init__(self):
            super().__init__("base", self._auto_device(torch))
            self.specialists = {name: LocalSeparator(name, self.device) for name in ("drums", "bass")}
            self.fft_size = 2048
            self.fft_hop = 512
            self.fft_window = torch.hann_window(self.fft_size, device=self.device)
            # Mixture phase helps low-frequency stability. Preserve the model's
            # phase in the upper bands where transients and texture are audible.
            frequencies = torch.linspace(0, self.samplerate / 2, self.fft_size // 2 + 1,
                                         device=self.device)
            self.phase_blend = (.15 + .4 / (1 + (frequencies / 650).square()))[None, None, :, None]

        def reuse_mixture_phase(self, pcm, stems):
            # Share each mask across stereo channels so processing preserves the
            # panning and relative phase of the original recording.
            names = list(stems)
            tracks = torch.from_numpy(np.stack([pcm, *(stems[name] for name in names)]))
            tracks = tracks.to(self.device).transpose(1, 2).contiguous()
            spectrum = torch.stft(tracks.flatten(0, 1), self.fft_size, self.fft_hop,
                                  window=self.fft_window, return_complex=True)
            spectrum = spectrum.reshape(len(names) + 1, 2, *spectrum.shape[1:])
            power = spectrum[1:].abs().square().mean(dim=1, keepdim=True)
            weights = (power + 1e-10) / (power + 1e-10).sum(dim=0, keepdim=True)
            mixture_phase = spectrum[0] * weights
            # Retain some of the model's phase estimate for sources that
            # overlap in frequency, where a mixture-only mask can leak.
            restored = spectrum[1:] + (mixture_phase - spectrum[1:]) * self.phase_blend
            wave = torch.istft(restored.flatten(0, 1), self.fft_size, self.fft_hop,
                               window=self.fft_window, length=len(pcm))
            wave = wave.reshape(len(names), 2, len(pcm)).transpose(1, 2).cpu().numpy()
            return dict(zip(names, wave))

        def separate(self, pcm, *args, **kwargs):
            # One more averaged prediction on the GPU reduces dependence on
            # the exact position of transients inside a model window.
            if self.device == "cuda" and kwargs.get("shifts") == 2:
                kwargs["shifts"] = 3
            stems = super().separate(pcm, *args, **kwargs)
            for name, specialist in self.specialists.items():
                stems[name] = specialist.separate(pcm, *args, **kwargs)[name]
            stems = self.reuse_mixture_phase(pcm, stems)
            # Keep the full mix identical to the captured audio at unity gain.
            # The difference belongs to Other so soloed stems stay isolated.
            stems["other"] = pcm - sum(stem for name, stem in stems.items() if name != "other")
            return stems

    return StemSeparator()


def analyse_stem_block(lighting, stems, master):
    import numpy as np
    guitar = stems[:, lighting.names.index("guitar"), :]
    sides = np.repeat(guitar[:, :, None], 2, axis=2)
    levels = np.sqrt(np.mean(guitar ** 2, axis=0))
    ratio = levels / max(float(levels.max()), 1e-9)
    # Suppress quiet crossfeed in the light signals without touching the audio.
    sides *= np.clip((ratio - .18) / .12, 0, 1)[None, :, None]
    return lighting.analyse(np.concatenate((stems, sides, stems.sum(axis=1)[:, None, :]), axis=1), master)


def create_output_engine(separator, capture, sample_rate):
    import numpy as np
    from bandfoss.engine.live_engine import LiveEngine
    from bandfoss.engine.ring import FloatRing

    class ImmediateOutputEngine(LiveEngine):
        def _loop(self):
            try:
                if not self.prime():
                    return
                while not self._stop.is_set():
                    separated = self._sep.separate(self._window, fast=True, shifts=2)
                    windowed = np.stack([separated[name] for name in self.names]) * self._hann
                    ready = self._carry + windowed[:, :self.H]
                    self._carry = windowed[:, self.H:]
                    self.out_ring.write(ready.transpose(1, 0, 2).reshape(self.H, -1))
                    incoming = self._cap.read_exact(self.H)
                    if incoming is None:
                        break
                    self._window = np.concatenate((self._window[self.H:], incoming))
            except Exception as error:
                send(error=f"Live separation stopped. {error}")
            finally:
                self.out_ring.close()

    engine = ImmediateOutputEngine(separator, capture, window_frames=WINDOW_SECONDS * sample_rate, start_output=False)
    engine.out_ring = FloatRing(8 * sample_rate, len(engine.names) * 2)
    return engine


def run():
    import soundcard

    speakers = endpoints(soundcard)
    if sys.argv[1] == "devices":
        default = soundcard.default_speaker().id
        send(devices=[{"id": key, "name": device.name, "default": key == default}
                      for key, device in speakers.items()])
        return

    import numpy as np
    from bandfoss.capture.wasapi_source import WasapiLoopbackCapture
    from bandfoss.config import SAMPLE_RATE, order_stems
    from live_stem_route import PlaybackRoute
    from live_stem_lighting import StemLighting
    from soundcard.mediafoundation import _Device, _Microphone, _ffi

    capture_id, output_id = sys.argv[2:4]
    if capture_id == output_id or capture_id not in speakers or output_id not in speakers:
        raise ValueError("Choose two different Windows playback devices.")

    class EndpointCapture(WasapiLoopbackCapture):
        discontinuities = 0
        input_peak = 0.0
        full_scale_samples = 0

        def _open(self):
            self._mic = _Microphone(_Device(capture_id), isloopback=True)
            self._recorder = self._mic.recorder(
                samplerate=self.samplerate, channels=self.channels, blocksize=self._block
            )
            self._recorder.__enter__()

        def _read_block(self):
            with warnings.catch_warnings(record=True) as captured:
                warnings.filterwarnings("always", message="data discontinuity in recording")
                block = super()._read_block()
            self.discontinuities += sum(
                str(warning.message) == "data discontinuity in recording" for warning in captured
            )
            if block is not None and block.size:
                magnitude = np.abs(block)
                self.input_peak = max(float(magnitude.max()), self.input_peak * .85)
                self.full_scale_samples += int(np.count_nonzero(magnitude >= .999))
            return block

    separator = load_separator()
    capture = EndpointCapture(block=DEVICE_BUFFER)
    engine = create_output_engine(separator, capture, SAMPLE_RATE)
    mix_lock = threading.Lock()
    mix = {}
    lighting_enabled = False
    requested_output = output_id
    stopping = threading.Event()
    route = PlaybackRoute(capture_id, output_id)

    def controls():
        nonlocal mix, requested_output, lighting_enabled
        for line in sys.stdin:
            instruction = json.loads(line)
            with mix_lock:
                if "mix" in instruction:
                    mix = instruction["mix"]
                if isinstance(instruction.get("lighting"), bool):
                    lighting_enabled = instruction["lighting"]
                target = instruction.get("output")
                if target in speakers and target != capture_id:
                    requested_output = target
        stopping.set()
        engine.out_ring.close()

    threading.Thread(target=controls, daemon=True).start()
    def open_player(stack, endpoint):
        return stack.enter_context(speakers[endpoint].player(
            samplerate=SAMPLE_RATE, channels=2, blocksize=DEVICE_BUFFER
        ))

    with ExitStack() as stack:
        player = open_player(stack, output_id)
        current_player = stack.pop_all()
        stack.callback(lambda: current_player.close())
        try:
            try:
                capture.start()
            except Exception as error:
                if "0x88890004" in str(error):
                    raise RuntimeError(
                        f"Windows lists {speakers[capture_id].name}, but its audio driver cannot open it. "
                        "Your normal output is still selected."
                    ) from error
                raise RuntimeError(f"Could not open {speakers[capture_id].name} for capture. {error}") from error
            engine.start()
            if stopping.is_set():
                return
            route.activate()
            send(stems=order_stems(engine.names), device=separator.device, output=output_id,
                 windowSeconds=WINDOW_SECONDS, buffering=True)
            block = 0
            buffering = True
            reserve = int(PLAYBACK_RESERVE_SECONDS * SAMPLE_RATE)
            limiter = 1.0
            underruns = 0
            previous_gains = None
            previous_master = None
            clock = None
            last_sample = np.zeros(2, dtype=np.float32)
            fade = np.linspace(0, 1, PLAYBACK_BLOCK, dtype=np.float32)[:, None]
            fading_in = True
            lighting = None
            guitar_index = engine.names.index("guitar")
            while not stopping.is_set():
                with mix_lock:
                    stem_gains = [mix.get(name, 1) for name in engine.names]
                    guitar_sides = [mix.get("guitarLeft", 1), mix.get("guitarRight", 1)]
                    master = mix.get("master", 1)
                    dry = mix.get("dry", False)
                    target = requested_output
                    draw_lights = lighting_enabled
                if target != output_id:
                    with ExitStack() as next_stack:
                        try:
                            candidate = open_player(next_stack, target)
                        except Exception as error:
                            with mix_lock:
                                if requested_output == target:
                                    requested_output = output_id
                            send(output=output_id, outputError=f"Could not send to {speakers[target].name}. {error}")
                        else:
                            current_player.close()
                            current_player = next_stack.pop_all()
                            player = candidate
                            output_id = target
                            send(output=output_id, outputError="")
                available = engine.out_ring.available
                needed = reserve if buffering else clock.frames_to_read(available)
                if available < needed:
                    if not engine._thread.is_alive():
                        break
                    if not buffering:
                        buffering = True
                        underruns += 1
                        send(buffering=True, underruns=underruns)
                    # Keep the device clock fed while the separator catches up.
                    write_playback(player, last_sample[None, :] * (1 - fade), stopping, _ffi)
                    last_sample.fill(0)
                    fading_in = True
                    continue
                if buffering:
                    buffering = False
                    clock = PlaybackClock(max(reserve, available - engine.H / 2))
                    needed = PLAYBACK_BLOCK
                    send(buffering=False)
                samples, count = engine.out_ring.read(needed)
                stems = samples[:count].reshape(count, len(engine.names), 2)
                gains = np.ones((len(engine.names), 2), dtype=np.float32)
                if not dry:
                    gains *= np.asarray(stem_gains, dtype=np.float32)[:, None]
                    gains[guitar_index] *= guitar_sides
                if previous_gains is not None and not np.array_equal(previous_gains, gains):
                    scaled = stems * np.linspace(previous_gains, gains, count, dtype=np.float32)
                else:
                    scaled = stems * gains[None, :, :]
                output = scaled.sum(axis=1)
                if previous_master is not None and previous_master != master:
                    output *= np.linspace(previous_master, master, count, dtype=np.float32)[:, None]
                else:
                    output *= master
                previous_gains, previous_master = gains, master
                peak = float(np.max(np.abs(output)))
                ceiling = min(1.0, .98 / max(peak, .001))
                if ceiling < limiter:
                    limiter = ceiling
                    output *= limiter
                else:
                    released = min(ceiling, limiter + (1.0 - limiter) * .12)
                    output *= np.linspace(limiter, released, count, dtype=np.float32)[:, None]
                    limiter = released
                output = fit_playback_block(output)
                if fading_in:
                    output *= fade
                    fading_in = False
                last_sample = output[-1].copy()
                write_playback(player, output, stopping, _ffi)
                if draw_lights:
                    if lighting is None:
                        lighting = StemLighting(SAMPLE_RATE, [*engine.names, "guitarLeft", "guitarRight", "mix"])
                    signals = analyse_stem_block(lighting, scaled, master)
                    # Use the midpoint of this block on the actual device queue.
                    playback_ms = max(0, player.currentpadding - len(output) / 2) * 1000 / SAMPLE_RATE
                    send(lighting=signals, bands=lighting.visualizer_bands(output), playbackMs=playback_ms)
                    for offset, event in lighting.snare_events:
                        relative = (offset / count - .5) * len(output) * 1000 / SAMPLE_RATE
                        send(lighting=event, playbackMs=max(0, playback_ms + relative))
                else:
                    lighting = None
                block += 1
                if block % 5 == 0:
                    levels = dict(zip(engine.names, np.max(np.abs(scaled), axis=(0, 2)).tolist()))
                    levels["guitarLeft"], levels["guitarRight"] = np.max(np.abs(scaled[:, guitar_index]), axis=0).tolist()
                    send(levels={**levels, "master": float(np.max(np.abs(output)))},
                         captureGaps=capture.discontinuities, inputPeak=capture.input_peak,
                         inputFullScaleSamples=capture.full_scale_samples)
        finally:
            try:
                route.restore()
            finally:
                engine.stop()
                capture.stop()


if __name__ == "__main__":
    try:
        if sys.argv[1] == "models":
            send(models=[{"file": file, "sha256": sha} for file, sha in MODELS.values()])
        else:
            run()
    except ImportError:
        send(error="Live separation needs the BandFOSS Python dependencies. Run npm run setup:live-stems.")
        sys.exit(1)
    except Exception as error:
        send(error=str(error))
        sys.exit(1)
