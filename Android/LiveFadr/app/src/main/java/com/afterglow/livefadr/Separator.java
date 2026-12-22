package com.afterglow.livefadr;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.File;
import java.io.IOException;
import java.nio.FloatBuffer;
import java.util.Arrays;
import java.util.Collections;

final class Separator implements AutoCloseable {
    static final int FRAMES = 343_980;
    static final int OVERLAP = FRAMES / 4;
    static final int STRIDE = FRAMES - OVERLAP;
    private final OrtEnvironment environment = OrtEnvironment.getEnvironment();
    private final OrtSession.SessionOptions options = new OrtSession.SessionOptions();
    private final OrtSession session;
    private final String inputName;
    private final float[] planar = new float[FRAMES * 2];

    Separator(File model) throws OrtException, IOException {
        OrtSession opened = null;
        try {
            options.setIntraOpNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() - 2)));
            opened = environment.createSession(model.getAbsolutePath(), options);
            if (opened.getInputNames().size() != 1 || opened.getOutputNames().size() != 1) {
                throw new IOException("Use the four-stem waveform HT-Demucs model listed in the README.");
            }
            inputName = opened.getInputNames().iterator().next();
            session = opened;
        } catch (OrtException | IOException | RuntimeException error) {
            try {
                if (opened != null) opened.close();
            } catch (OrtException closing) {
                error.addSuppressed(closing);
            } finally {
                options.close();
            }
            throw error;
        }
    }

    float[][] separate(float[] stereo, int frames) throws OrtException, IOException {
        Arrays.fill(planar, 0);
        for (int frame = 0; frame < frames; frame++) {
            planar[frame] = stereo[frame * 2];
            planar[FRAMES + frame] = stereo[frame * 2 + 1];
        }
        try (OnnxTensor input = OnnxTensor.createTensor(environment, FloatBuffer.wrap(planar), new long[]{1, 2, FRAMES});
             OrtSession.Result result = session.run(Collections.singletonMap(inputName, input))) {
            if (!(result.get(0) instanceof OnnxTensor output) ||
                    !Arrays.equals(output.getInfo().getShape(), new long[]{1, 4, 2, FRAMES})) {
                throw new IOException("The selected model has an incompatible output shape.");
            }
            FloatBuffer values = output.getFloatBuffer();
            float[][] stems = new float[4][];
            for (int stem : new int[]{0, 1, 3}) {
                stems[stem] = new float[frames * 2];
                int base = stem * 2 * FRAMES;
                for (int frame = 0; frame < frames; frame++) {
                    float left = values.get(base + frame);
                    float right = values.get(base + FRAMES + frame);
                    stems[stem][frame * 2] = Float.isFinite(left) ? left : 0;
                    stems[stem][frame * 2 + 1] = Float.isFinite(right) ? right : 0;
                }
            }
            return stems;
        }
    }

    @Override
    public void close() throws OrtException {
        try { session.close(); }
        finally { options.close(); }
    }
}
