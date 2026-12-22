package com.afterglow.livefadr;

import java.util.Arrays;

final class StemMix {
    static final String[] NAMES = {"Drums", "Bass", "Other", "Vocals"};
    private final float[] levels = {1, 1, 1, 1};
    private final boolean[] muted = new boolean[4];
    private final boolean[] solo = new boolean[4];
    private float master = 1;

    synchronized void level(int stem, float gain) { levels[stem] = gain; }
    synchronized void mute(int stem, boolean enabled) { muted[stem] = enabled; }
    synchronized void solo(int stem, boolean enabled) { solo[stem] = enabled; }
    synchronized void master(float value) { master = value; }

    synchronized void gains(float[] destination) {
        boolean hasSolo = solo[0] || solo[1] || solo[2] || solo[3];
        for (int i = 0; i < 4; i++) destination[i] = muted[i] || (hasSolo && !solo[i]) ? 0 : levels[i];
        destination[4] = master;
    }

    static void blend(float[][] previous, int tailStart, float[][] current, int overlap) {
        for (int stem : new int[]{0, 1, 3}) {
            for (int frame = 0; frame < overlap; frame++) {
                float incoming = (frame + 1f) / overlap;
                for (int ch = 0; ch < 2; ch++) {
                    int at = frame * 2 + ch;
                    current[stem][at] =
                        previous[stem][at + tailStart * 2] * (1 - incoming) + current[stem][at] * incoming;
                }
            }
        }
    }

    static float[] slice(float[] source, int startFrame, int frames) {
        return Arrays.copyOfRange(source, startFrame * 2, (startFrame + frames) * 2);
    }

    static float sample(float[][] stems, float dry, int index, float[] gains) {
        float value = dry;
        if (stems != null) {
            float drums = stems[0][index], bass = stems[1][index], vocals = stems[3][index];
            float other = value - drums - bass - vocals;
            value = drums * gains[0] + bass * gains[1] + other * gains[2] + vocals * gains[3];
        }
        return Math.max(-1, Math.min(1, value * gains[4]));
    }
}
