package com.afterglow.livefadr;

import java.io.DataInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

final class WaveInput {
    static final int RATE = 44_100;
    private final DataInputStream input;
    private final byte[] buffer = new byte[16_384];
    private long remaining;

    WaveInput(InputStream stream) throws IOException {
        input = new DataInputStream(stream);
        if (!readTag().equals("RIFF")) throw new IOException("Jellyfin did not return a WAV stream.");
        readSize();
        if (!readTag().equals("WAVE")) throw new IOException("Invalid WAV stream.");
        boolean formatSeen = false;
        for (int chunk = 0; chunk < 64; chunk++) {
            String name = readTag();
            long length = readSize();
            if (name.equals("data")) {
                if (!formatSeen) throw new IOException("The WAV stream has no audio format.");
                remaining = length == 0xffffffffL || length == 0 ? Long.MAX_VALUE : length;
                return;
            }
            if (length > 1_048_576) throw new IOException("Unexpected WAV metadata size.");
            long consumed = 0;
            if (name.equals("fmt ") && length >= 16) {
                int encoding = readShort();
                int channels = readShort();
                long rate = readSize();
                readSize();
                int alignment = readShort();
                int bits = readShort();
                if (encoding != 1 || channels != 2 || rate != RATE || alignment != 4 || bits != 16) {
                    throw new IOException("Jellyfin must return 44.1 kHz stereo PCM16.");
                }
                consumed = 16;
                formatSeen = true;
            }
            skip(length - consumed + (length & 1));
        }
        throw new IOException("The WAV stream has no audio data.");
    }

    int read(float[] samples, int offset, int frames) throws IOException {
        int total = 0;
        while (total < frames && remaining > 0) {
            int count = (int) Math.min((long) (frames - total) * 4, Math.min(buffer.length, remaining));
            int read = 0;
            while (read < count) {
                int received = input.read(buffer, read, count - read);
                if (received < 0) {
                    if (remaining != Long.MAX_VALUE) throw new EOFException("Jellyfin ended the WAV stream early.");
                    break;
                }
                read += received;
            }
            if (read % 4 != 0) throw new IOException("Jellyfin returned an incomplete audio frame.");
            for (int i = 0; i < read; i += 2) {
                samples[(offset + total) * 2 + i / 2] = (short) ((buffer[i] & 255) | buffer[i + 1] << 8) / 32768f;
            }
            total += read / 4;
            if (remaining != Long.MAX_VALUE) remaining -= read;
            if (read < count) break;
        }
        return total;
    }

    private String readTag() throws IOException {
        byte[] tag = new byte[4];
        input.readFully(tag);
        return new String(tag, StandardCharsets.US_ASCII);
    }

    private long readSize() throws IOException {
        return Integer.toUnsignedLong(Integer.reverseBytes(input.readInt()));
    }

    private int readShort() throws IOException {
        return Short.toUnsignedInt(Short.reverseBytes(input.readShort()));
    }

    private void skip(long count) throws IOException {
        while (count > 0) {
            int size = (int) Math.min(count, buffer.length);
            input.readFully(buffer, 0, size);
            count -= size;
        }
    }
}
