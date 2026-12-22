package com.afterglow.livefadr;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

final class Playback {
    interface Events {
        void update(String message, boolean stems);
        void finished(String error);
    }

    static final AudioAttributes ATTRIBUTES = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private record Block(float[][] stems, float[] dry, int stemOffset, int frames, String error) {}
    private final ArrayBlockingQueue<Block> queue = new ArrayBlockingQueue<>(2);
    private final StemMix mix;
    private final Events events;
    private final Thread output;
    private volatile boolean stopped;
    private volatile boolean paused;
    private volatile java.util.concurrent.Future<?> producer;
    private volatile long positionMs;
    private final long startMs;
    private long framesWritten;

    Playback(ExecutorService inference, Jellyfin jellyfin, Jellyfin.Song song, long startMs, boolean startPaused,
             File model, StemMix mix, Events events) {
        this.startMs = startMs;
        positionMs = startMs;
        paused = startPaused;
        this.mix = mix;
        this.events = events;
        output = new Thread(this::play, "Live Fadr output");
        producer = inference.submit(() -> produce(jellyfin, song, model));
        output.start();
    }

    void pause(boolean value) { paused = value; }
    long positionMs() { return positionMs; }

    void stop() {
        stopped = true;
        producer.cancel(true);
        output.interrupt();
    }

    private void produce(Jellyfin jellyfin, Jellyfin.Song song, File model) {
        HttpURLConnection stream = null;
        try (Separator separator = model.isFile() ? new Separator(model) : null) {
            stream = jellyfin.stream(song, startMs);
            Jellyfin.requireSuccess(stream);
            try (var input = new BufferedInputStream(stream.getInputStream(), 64 * 1024)) {
                WaveInput wave = new WaveInput(input);
                if (separator == null) readDry(wave);
                else readStems(wave, separator);
            }
            queue.put(new Block(null, null, 0, 0, null));
        } catch (InterruptedException cancelled) {
            Thread.currentThread().interrupt();
        } catch (Exception | LinkageError error) {
            String message = error.getLocalizedMessage();
            if (message == null || message.startsWith("http")) message = "Could not prepare this song.";
            try {
                if (!stopped) queue.put(new Block(null, null, 0, 0, message));
            } catch (InterruptedException cancelled) {
                Thread.currentThread().interrupt();
            }
        } finally {
            if (stream != null) stream.disconnect();
        }
    }

    private void readDry(WaveInput wave) throws IOException, InterruptedException {
        while (!stopped) {
            float[] dry = new float[8192];
            int frames = wave.read(dry, 0, dry.length / 2);
            if (frames == 0) return;
            queue.put(new Block(null, dry, 0, frames, null));
        }
    }

    private void readStems(WaveInput wave, Separator separator) throws Exception {
        float[] window = new float[Separator.FRAMES * 2];
        float[][] previous = null;
        while (!stopped) {
            int retained = previous == null ? 0 : Separator.OVERLAP;
            int added = wave.read(window, retained, Separator.FRAMES - retained);
            if (added == 0) {
                if (retained > 0) queue.put(new Block(previous, StemMix.slice(window, 0, retained), Separator.STRIDE, retained, null));
                return;
            }
            int frames = retained + added;
            float[][] stems = separator.separate(window, frames);
            if (previous != null) StemMix.blend(previous, Separator.STRIDE, stems, retained);
            boolean full = frames == Separator.FRAMES;
            int emit = full ? Separator.STRIDE : frames;
            queue.put(new Block(stems, StemMix.slice(window, 0, emit), 0, emit, null));
            if (!full) return;
            System.arraycopy(window, Separator.STRIDE * 2, window, 0, Separator.OVERLAP * 2);
            previous = stems;
        }
    }

    private void play() {
        AudioTrack track = null;
        try {
            int minimum = AudioTrack.getMinBufferSize(WaveInput.RATE, AudioFormat.CHANNEL_OUT_STEREO,
                AudioFormat.ENCODING_PCM_FLOAT);
            if (minimum <= 0) throw new IOException("This device did not accept stereo float audio.");
            track = new AudioTrack.Builder().setAudioAttributes(ATTRIBUTES)
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(WaveInput.RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).build())
                .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(Math.max(minimum, 16_384)).build();
            boolean active = false;
            boolean mixing = false;
            while (!stopped) {
                awaitResume(track);
                Block block = queue.poll();
                if (block == null) {
                    if (active) events.update("Buffering audio…", mixing);
                    block = queue.take();
                    active = false;
                }
                if (block.frames() == 0) {
                    if (block.error() == null) drain(track);
                    if (!stopped) events.finished(block.error());
                    return;
                }
                if (!active) {
                    mixing = block.stems() != null;
                    events.update(mixing ? "Live stems" : "Original mix", mixing);
                    active = true;
                }
                write(track, block);
            }
        } catch (InterruptedException cancelled) {
            Thread.currentThread().interrupt();
        } catch (Exception error) {
            if (!stopped) events.finished(error.getLocalizedMessage() == null ? "Audio output failed." : error.getLocalizedMessage());
        } finally {
            if (!stopped) producer.cancel(true);
            if (track != null) {
                track.release();
            }
        }
    }

    private void write(AudioTrack track, Block block) throws InterruptedException, IOException {
        float[] outputSamples = new float[512];
        float[] gains = new float[5];
        for (int start = 0; start < block.frames() * 2; start += outputSamples.length) {
            awaitResume(track);
            int size = Math.min(outputSamples.length, block.frames() * 2 - start);
            mix.gains(gains);
            int source = block.stemOffset() * 2 + start;
            for (int i = 0; i < size; i++) {
                outputSamples[i] = StemMix.sample(block.stems(), block.dry()[start + i], source + i, gains);
            }
            int written = 0;
            while (written < size) {
                awaitResume(track);
                int count = track.write(outputSamples, written, size - written, AudioTrack.WRITE_NON_BLOCKING);
                if (count < 0) throw new IOException("Android audio output failed.");
                if (count == 0) Thread.sleep(5);
                written += count;
                framesWritten += count / 2;
                updatePosition(track);
            }
        }
    }

    private void awaitResume(AudioTrack track) throws InterruptedException {
        if (paused && track.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) track.pause();
        while (paused && !stopped) Thread.sleep(25);
        if (stopped) throw new InterruptedException();
        if (track.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) track.play();
    }

    private void drain(AudioTrack track) throws InterruptedException {
        while (Integer.toUnsignedLong(track.getPlaybackHeadPosition()) < framesWritten && !stopped) {
            awaitResume(track);
            updatePosition(track);
            Thread.sleep(10);
        }
        updatePosition(track);
    }

    private void updatePosition(AudioTrack track) {
        positionMs = startMs + Integer.toUnsignedLong(track.getPlaybackHeadPosition()) * 1000 / WaveInput.RATE;
    }
}
