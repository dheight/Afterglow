"""Extract lighting signals from the same stem blocks sent to playback."""
import numpy as np


class StemLighting:
    def __init__(self, sample_rate, names):
        self.rate = sample_rate
        self.names = names
        self.history = {}
        self.previous_bands = np.zeros(6)
        self.noise_floor = np.zeros(6)
        self.last_hits = {}
        self.frames = 0
        self.snare_tail = np.zeros(512, dtype=np.float32)
        self.snare_mid = 0.0
        self.snare_floor = 0.0
        self.last_snare = -np.inf
        self.snare_events = []
        self.visualizer_windows = {}
        self.visualizer_previous = np.zeros(3)
        self.visualizer_ceiling = np.array([.08, .10, .035])

    def visualizer_bands(self, stereo):
        length = len(stereo)
        if length not in self.visualizer_windows:
            positions = np.fft.rfftfreq(length, 1 / self.rate)
            self.visualizer_windows[length] = (np.hanning(length), [
                (positions >= low) & (positions < high)
                for low, high in ((45, 220), (220, 2400), (2400, 9000))
            ])
        window, bands = self.visualizer_windows[length]
        spectrum = np.fft.rfft(stereo * window[:, None], axis=0)
        power = np.abs(spectrum) ** 2
        energy = np.array([np.sqrt(power[band].sum(axis=0).mean()) for band in bands]) * (2 / length)
        rise = np.maximum(0, energy - self.visualizer_previous)
        self.visualizer_previous = energy
        self.visualizer_ceiling = np.maximum.reduce((
            np.array([.045, .055, .020]), self.visualizer_ceiling * .989, energy,
        ))
        # Keep steady energy visible and give short attacks room to stand out.
        return np.clip((energy * .55 + rise * 1.65) / self.visualizer_ceiling, 0, 1).tolist()

    def pitch(self, name, wave):
        wave = wave[:len(wave) // 4 * 4].reshape(-1, 4).mean(axis=1)
        previous = self.history.get(name)
        self.history[name] = wave
        if previous is not None:
            wave = np.concatenate((previous, wave))
        wave = wave - wave.mean()
        rate = self.rate / 4
        lo, hi = int(rate / 1200), min(int(rate / 35), len(wave) // 2)
        spectrum = np.fft.rfft(wave, n=2 * len(wave))
        correlation = np.fft.irfft(np.abs(spectrum) ** 2)[:hi + 2]
        energy = np.r_[0, np.cumsum(wave ** 2)]
        lag = np.arange(len(correlation))
        normalization = np.sqrt(energy[len(wave) - lag] * (energy[-1] - energy[lag]))
        correlation /= np.maximum(normalization, 1e-9)
        peaks = np.flatnonzero((correlation[1:-1] > correlation[:-2]) &
                               (correlation[1:-1] >= correlation[2:])) + 1
        for period in peaks:
            if lo <= period <= hi and correlation[period] >= .78:
                return int(round(69 + 12 * np.log2(rate / period / 440))) % 12
        return None

    def drum_hits(self, wave):
        magnitude = np.abs(np.fft.rfft(wave * np.hanning(len(wave)))) * (4 / len(wave))
        frequency = np.fft.rfftfreq(len(wave), 1 / self.rate)
        bounds = ((38, 100), (100, 215), (215, 450), (520, 2800), (3200, 6300), (6500, 14500))
        bands = np.array([magnitude[(frequency >= lo) & (frequency < hi)].sum()
                          for lo, hi in bounds])
        rise = np.maximum(0, bands - self.previous_bands)
        onset = np.maximum(0, rise - self.noise_floor * 1.6)
        self.noise_floor += (rise - self.noise_floor) * .09
        self.previous_bands = bands
        low, low_mid, body, mid, high, top = onset
        # Snare bleed can raise the low band, but a kick needs a sub-bass peak.
        sub = magnitude[(frequency >= 38) & (frequency < 100)]
        kick = max(0, low - .28 * low_mid - .08 * body)
        if sub.max(initial=0) < .025:
            kick = 0
        hits = (
            ("kick", kick, .040, .09),
            ("tom", body - mid * .45 - low * .35, .055, .1),
            ("hat", top - high * .65, .025, .065),
            ("cymbal", min(high, top) - mid * .2, .035, .14),
        )
        signals = {}
        now = self.frames / self.rate
        for name, score, threshold, cooldown in hits:
            if score >= threshold and now - self.last_hits.get(name, -np.inf) >= cooldown:
                self.last_hits[name] = now
                signals[name] = {"level": float(min(1, .25 + .35 * np.log2(1 + score / threshold)))}
        return signals

    def snare_hits(self, wave):
        hop = 512
        frequency = np.fft.rfftfreq(2 * hop, 1 / self.rate)
        window = np.hanning(2 * hop)
        for offset in range(0, len(wave), hop):
            piece = wave[offset:offset + hop]
            if len(piece) < hop:
                piece = np.pad(piece, (0, hop - len(piece)))
            frame = np.concatenate((self.snare_tail, piece))
            self.snare_tail = piece
            magnitude = np.abs(np.fft.rfft(frame * window)) * (2 / hop)
            low = magnitude[(frequency >= 38) & (frequency < 155)].sum()
            body = magnitude[(frequency >= 155) & (frequency < 460)].sum()
            attack = magnitude[(frequency >= 680) & (frequency < 3600)]
            mid = attack.sum()
            hiss = magnitude[(frequency >= 4500) & (frequency < 14500)].sum()
            rise = max(0, mid - self.snare_mid * .82)
            threshold = max(.027, self.snare_floor * 1.65)
            self.snare_floor += (rise - self.snare_floor) * .08
            self.snare_mid = mid
            spread = mid / max(float(attack.max(initial=0)), 1e-9)
            # A regular snare has body and a broad attack. A sidestick has
            # less body and a more concentrated attack, with little cymbal hiss.
            regular = (body >= .021 and mid >= body + low * .65 and spread >= 4.5 and hiss < mid * 2.1
                       and low < max(body * 1.4, mid * .85))
            sidestick = (2 <= spread < 15 and mid >= .050 and body < mid * .45
                         and hiss < mid * .75 and low < mid * .75)
            position = self.frames - len(wave) + offset
            if (regular or sidestick) and rise >= threshold and position - self.last_snare >= self.rate * .034:
                self.last_snare = position
                level = min(1, .25 + .35 * np.log2(1 + rise / threshold))
                self.snare_events.append((offset, {"snare": {"level": float(level)}}))

    def analyse(self, stems, master):
        self.frames += len(stems)
        self.snare_events = []
        signals = {}
        for name, stereo in zip(self.names, stems.transpose(1, 0, 2)):
            wave = stereo.mean(axis=1)
            rms = float(np.sqrt(np.mean(stereo ** 2))) * master
            note = self.pitch(name, wave) if rms > .004 and name in ("vocals", "guitar", "guitarLeft", "guitarRight", "piano", "bass", "mix") else None
            if rms <= .004:
                self.history.pop(name, None)
            signals[name] = {"level": min(1, max(0, rms - .002) ** .62 * 3.2), "note": note}
            if name == "drums":
                signals.update(self.drum_hits(wave * master))
                self.snare_hits(wave * master)
        return signals
