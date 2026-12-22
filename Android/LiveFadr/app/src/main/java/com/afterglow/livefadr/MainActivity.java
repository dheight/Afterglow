package com.afterglow.livefadr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int PICK_MODEL = 7;
    private static final int BACKGROUND = 0xff111716;
    private static final int PANEL = 0xff202a27;
    private static final int TEXT = 0xffeff7f2;
    private static final int SECONDARY = 0xffa4b9b0;
    private static final int ACCENT = 0xff9ce8b8;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService requests = Executors.newFixedThreadPool(2);
    private final ExecutorService inference = Executors.newSingleThreadExecutor();
    private final StemMix mix = new StemMix();
    private final List<Jellyfin.Song> songs = new ArrayList<>();
    private final List<Jellyfin.Shelf> shelves = new ArrayList<>();
    private final List<View> stemControls = new ArrayList<>();
    private final float[] levels = {1, 1, 1, 1};
    private final boolean[] muted = new boolean[4];
    private final boolean[] solo = new boolean[4];
    private final Runnable clock = new Runnable() {
        @Override public void run() {
            updatePosition();
            main.postDelayed(this, 300);
        }
    };
    private SharedPreferences preferences;
    private Jellyfin jellyfin;
    private File model;
    private LinearLayout root, content, libraryRows;
    private TextView libraryStatus, playbackStatusView, trackLabel, timeLabel;
    private SeekBar progress;
    private Button pauseButton, importButton, previousButton, nextButton;
    private ImageView artwork;
    private Jellyfin.Song requestedArtwork;
    private Bitmap currentArtwork;
    private Playback playback;
    private Jellyfin.Song currentSong;
    private List<Jellyfin.Song> queue = Collections.emptyList();
    private int queueIndex, requestVersion, playbackVersion;
    private String device, query = "", playbackStatus = "Choose a song from your library";
    private String category = "MusicAlbum";
    private Jellyfin.Shelf shelf;
    private boolean paused, stemReady, installing, mixerOpen, visible, loading, seeking;
    private int total;
    private float master = 1;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocus;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        preferences = getSharedPreferences("live-fadr", MODE_PRIVATE);
        device = preferences.getString("device", null);
        if (device == null) {
            device = UUID.randomUUID().toString();
            preferences.edit().putString("device", device).apply();
        }
        model = new File(getFilesDir(), "htdemucs.onnx");
        audioManager = getSystemService(AudioManager.class);
        audioFocus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(Playback.ATTRIBUTES).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(change -> {
                if (change < 0 && playback != null && !paused) setPaused(true);
            }, main).build();
        String token = preferences.getString("token", null);
        if (token == null) showSignIn();
        else {
            jellyfin = new Jellyfin(preferences.getString("server", ""), device, token, preferences.getString("user", ""));
            showApp(false);
            loadLibrary(true);
        }
        main.post(clock);
    }

    @Override protected void onStart() {
        super.onStart();
        visible = true;
    }

    @Override protected void onStop() {
        visible = false;
        if (playback != null && !paused) setPaused(true);
        super.onStop();
    }

    @Override protected void onDestroy() {
        stopPlayback();
        main.removeCallbacksAndMessages(null);
        requests.shutdownNow();
        inference.shutdownNow();
        super.onDestroy();
    }

    private void surface() {
        root = vertical();
        root.setBackgroundColor(BACKGROUND);
        applyInsets();
        LinearLayout heading = horizontal();
        TextView logo = text("Live Fadr", 29, TEXT);
        logo.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        heading.addView(logo, new LinearLayout.LayoutParams(0, -2, 1));
        if (jellyfin != null) heading.addView(button("Sign out", () -> {
            stopPlayback();
            currentSong = null;
            requestedArtwork = null;
            currentArtwork = null;
            queue = Collections.emptyList();
            category = "MusicAlbum";
            shelf = null;
            query = "";
            playbackStatus = "Choose a song from your library";
            requestVersion++;
            loading = false;
            jellyfin = null;
            preferences.edit().remove("token").remove("user").apply();
            songs.clear();
            shelves.clear();
            showSignIn();
        }));
        root.addView(heading);
        setContentView(root);
    }

    private void applyInsets() {
        root.setPadding(dp(18), dp(12), dp(18), dp(12));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                var edges = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                view.setPadding(dp(18) + edges.left, dp(12) + edges.top, dp(18) + edges.right, dp(12) + edges.bottom);
                return insets;
            });
        }
    }

    private void showSignIn() {
        surface();
        ScrollView scroll = scroll();
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout form = vertical();
        scroll.addView(form);
        form.addView(text("Connect to Jellyfin", 22, TEXT));
        EditText server = field("Server URL", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        server.setText(preferences.getString("server", ""));
        EditText username = field("Username", InputType.TYPE_CLASS_TEXT);
        EditText password = field("Password", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        form.addView(server);
        form.addView(username);
        form.addView(password);
        form.addView(text("Use HTTPS when connecting outside your private network.", 14, SECONDARY));
        Button connect = button("Sign in", null);
        TextView status = text("", 15, SECONDARY);
        form.addView(connect);
        form.addView(status);
        connect.setOnClickListener(view -> {
            String address = server.getText().toString().trim();
            String name = username.getText().toString().trim();
            String secret = password.getText().toString();
            if (address.isEmpty() || name.isEmpty()) {
                status.setText("Enter your server URL and username.");
                return;
            }
            connect.setEnabled(false);
            status.setText("Connecting…");
            requests.execute(() -> {
                try {
                    Jellyfin session = new Jellyfin(address, device, null, null).signIn(name, secret);
                    main.post(() -> {
                        if (isDestroyed()) return;
                        jellyfin = session;
                        preferences.edit().putString("server", session.server).putString("token", session.token)
                            .putString("user", session.userId).apply();
                        hideKeyboard(connect);
                        selectLibrary("MusicAlbum");
                    });
                } catch (Exception error) {
                    main.post(() -> {
                        connect.setEnabled(true);
                        status.setText(message(error));
                    });
                }
            });
        });
    }

    private void showApp(boolean mixer) {
        mixerOpen = mixer;
        artwork = null;
        surface();
        LinearLayout navigation = horizontal();
        navigation.addView(button("Library", () -> showApp(false)));
        navigation.addView(button("Now Playing", () -> showApp(true)));
        root.addView(navigation);
        ScrollView scroll = scroll();
        content = vertical();
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        if (mixer) buildMixer();
        else buildLibrary();
        buildTransport();
        refreshPlayback();
    }

    private void selectLibrary(String kind) {
        category = kind;
        shelf = null;
        query = "";
        showApp(false);
        loadLibrary(true);
    }

    private void buildLibrary() {
        LinearLayout tabs = horizontal();
        tabs.addView(button("Albums", () -> selectLibrary("MusicAlbum")));
        tabs.addView(button("Artists", () -> selectLibrary("MusicArtist")));
        tabs.addView(button("Songs", () -> selectLibrary("Audio")));
        content.addView(tabs);
        String title = shelf != null ? shelf.name() : switch (category) {
            case "MusicAlbum" -> "Albums";
            case "MusicArtist" -> "Artists";
            default -> "Songs";
        };
        content.addView(text(title, 24, TEXT));
        LinearLayout searchRow = horizontal();
        EditText search = field("Search " + (shelf != null ? "songs" : title.toLowerCase(Locale.ROOT)), InputType.TYPE_CLASS_TEXT);
        search.setSingleLine(true);
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        search.setText(query);
        Runnable submit = () -> {
            query = search.getText().toString().trim();
            hideKeyboard(search);
            loadLibrary(true);
        };
        search.setOnEditorActionListener((view, action, event) -> {
            if (action != android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH) return false;
            submit.run();
            return true;
        });
        searchRow.addView(search, new LinearLayout.LayoutParams(0, -2, 1));
        searchRow.addView(button("Search", submit));
        content.addView(searchRow);
        libraryStatus = text("", 14, SECONDARY);
        content.addView(libraryStatus);
        libraryRows = vertical();
        content.addView(libraryRows);
        drawLibrary();
    }

    private void loadLibrary(boolean reset) {
        Jellyfin session = jellyfin;
        if (session == null) return;
        int version = ++requestVersion;
        if (reset) {
            songs.clear();
            shelves.clear();
            total = 0;
        }
        loading = true;
        drawLibrary();
        Jellyfin.Shelf selection = shelf;
        String type = category;
        String term = query;
        boolean tracks = selection != null || type.equals("Audio");
        int offset = tracks ? songs.size() : shelves.size();
        requests.execute(() -> {
            try {
                if (tracks) {
                    Jellyfin.Page page = session.songs(term, offset, selection, type.equals("MusicArtist"));
                    main.post(() -> {
                        if (version != requestVersion || isDestroyed()) return;
                        songs.addAll(page.songs());
                        total = page.songs().isEmpty() ? songs.size() : page.total();
                        loading = false;
                        drawLibrary();
                    });
                } else {
                    Jellyfin.Shelves page = session.shelves(type, term, offset);
                    main.post(() -> {
                        if (version != requestVersion || isDestroyed()) return;
                        shelves.addAll(page.entries());
                        total = page.entries().isEmpty() ? shelves.size() : page.total();
                        loading = false;
                        drawLibrary();
                    });
                }
            } catch (Exception error) {
                main.post(() -> {
                    if (version != requestVersion || isDestroyed()) return;
                    loading = false;
                    drawLibrary();
                    if (!mixerOpen) libraryStatus.setText(message(error));
                });
            }
        });
    }

    private void drawLibrary() {
        if (mixerOpen || libraryRows == null) return;
        libraryRows.removeAllViews();
        for (Jellyfin.Shelf entry : shelves) {
            libraryRows.addView(libraryItem(entry.name(), entry.artist(), () -> {
                shelf = entry;
                query = "";
                showApp(false);
                loadLibrary(true);
            }));
        }
        for (int index = 0; index < songs.size(); index++) {
            Jellyfin.Song item = songs.get(index);
            int selected = index;
            String subtitle = item.artist();
            if (!item.album().isEmpty()) subtitle += (subtitle.isEmpty() ? "" : " · ") + item.album();
            libraryRows.addView(libraryItem(item.title(), subtitle, () -> {
                queue = new ArrayList<>(songs);
                play(selected);
                showApp(true);
            }));
        }
        int count = songs.size() + shelves.size();
        libraryStatus.setText(loading ? "Loading…" : count == 0 ? "No results" : "");
        if (!loading && count < total) libraryRows.addView(button("Load more", () -> loadLibrary(false)));
    }

    private void buildMixer() {
        stemControls.clear();
        LinearLayout nowPlaying = horizontal();
        artwork = new ImageView(this);
        artwork.setScaleType(ImageView.ScaleType.CENTER_CROP);
        artwork.setBackground(background(PANEL));
        artwork.setClipToOutline(true);
        artwork.setVisibility(View.GONE);
        nowPlaying.addView(artwork, new LinearLayout.LayoutParams(dp(78), dp(78)));
        Button queueButton = button("Play queue", this::showQueue);
        queueButton.setEnabled(!queue.isEmpty());
        nowPlaying.addView(queueButton);
        content.addView(nowPlaying);
        content.addView(text("Stem mixer", 25, TEXT));
        importButton = button(model.isFile() ? "Replace stem model" : "Install stem model", this::selectModel);
        content.addView(importButton);
        if (!model.isFile()) {
            content.addView(text("Install the HT-Demucs ONNX model once to enable stem controls.", 15, SECONDARY));
            content.addView(button("Get the stem model", () -> {
                Uri address = Uri.parse("https://huggingface.co/ipsilondev/htdemucs-onnx/tree/main");
                try { startActivity(new Intent(Intent.ACTION_VIEW, address)); }
                catch (android.content.ActivityNotFoundException unavailable) {
                    playbackStatus = "Open the model link from the project README.";
                    refreshPlayback();
                }
            }));
        }
        for (int stem : new int[]{3, 0, 1, 2}) {
            LinearLayout card = vertical();
            card.setBackground(background(PANEL));
            card.setPadding(dp(12), dp(8), dp(12), dp(8));
            LinearLayout header = horizontal();
            String name = StemMix.NAMES[stem];
            int channel = stem;
            TextView label = text(name, 18, TEXT);
            header.addView(label, new LinearLayout.LayoutParams(0, -2, 1));
            Button mute = button(muted[stem] ? "Unmute" : "Mute", null);
            mute.setContentDescription((muted[stem] ? "Unmute " : "Mute ") + name);
            mute.setOnClickListener(view -> {
                muted[channel] = !muted[channel];
                mix.mute(channel, muted[channel]);
                mute.setText(muted[channel] ? "Unmute" : "Mute");
                mute.setContentDescription((muted[channel] ? "Unmute " : "Mute ") + name);
            });
            Button isolate = button(solo[stem] ? "Unsolo" : "Solo", null);
            isolate.setContentDescription((solo[stem] ? "Unsolo " : "Solo ") + name);
            isolate.setOnClickListener(view -> {
                solo[channel] = !solo[channel];
                mix.solo(channel, solo[channel]);
                isolate.setText(solo[channel] ? "Unsolo" : "Solo");
                isolate.setContentDescription((solo[channel] ? "Unsolo " : "Solo ") + name);
            });
            header.addView(mute);
            header.addView(isolate);
            card.addView(header);
            SeekBar fader = fader(name + " level", levels[stem], gain -> {
                levels[channel] = gain;
                mix.level(channel, gain);
            });
            card.addView(fader);
            stemControls.add(mute);
            stemControls.add(isolate);
            stemControls.add(fader);
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
            params.topMargin = dp(8);
            content.addView(card, params);
        }
        content.addView(text("Master", 17, TEXT));
        content.addView(fader("Master level", master, gain -> {
            master = gain;
            mix.master(gain);
        }));
    }

    private void showQueue() {
        String[] names = new String[queue.size()];
        for (int index = 0; index < names.length; index++) names[index] = queue.get(index).title();
        new AlertDialog.Builder(this).setTitle("Play queue").setSingleChoiceItems(names, queueIndex, (dialog, index) -> {
            dialog.dismiss();
            play(index);
        }).setNegativeButton("Close", null).show();
    }

    private void refreshArtwork() {
        if (artwork == null) return;
        Jellyfin.Song song = currentSong;
        if (song != requestedArtwork) {
            requestedArtwork = song;
            currentArtwork = null;
            if (song != null) {
                Jellyfin session = jellyfin;
                requests.execute(() -> {
                    try {
                        byte[] encoded = session.cover(song);
                        if (encoded == null) return;
                        BitmapFactory.Options options = new BitmapFactory.Options();
                        options.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(encoded, 0, encoded.length, options);
                        if (options.outWidth < 1 || options.outHeight < 1 ||
                                options.outWidth > 1024 || options.outHeight > 1024) return;
                        options.inJustDecodeBounds = false;
                        Bitmap image = BitmapFactory.decodeByteArray(encoded, 0, encoded.length, options);
                        main.post(() -> {
                            if (session != jellyfin || song != currentSong || song != requestedArtwork || isDestroyed()) return;
                            currentArtwork = image;
                            refreshArtwork();
                        });
                    } catch (IOException unavailable) {
                        // An unavailable cover does not affect library access or playback.
                    }
                });
            }
        }
        artwork.setImageBitmap(currentArtwork);
        artwork.setVisibility(currentArtwork == null ? View.GONE : View.VISIBLE);
    }

    private void buildTransport() {
        LinearLayout transport = vertical();
        transport.setBackground(background(PANEL));
        transport.setPadding(dp(12), dp(6), dp(12), dp(6));
        trackLabel = text("", 17, TEXT);
        trackLabel.setOnClickListener(view -> showApp(true));
        transport.addView(trackLabel);
        playbackStatusView = text("", 14, SECONDARY);
        transport.addView(playbackStatusView);
        LinearLayout buttons = horizontal();
        previousButton = button("Previous", () -> play(queueIndex - 1));
        buttons.addView(previousButton);
        pauseButton = button("Play", () -> {
            if (playback == null) play(queueIndex);
            else setPaused(!paused);
        });
        buttons.addView(pauseButton);
        nextButton = button("Next", () -> play(queueIndex + 1));
        buttons.addView(nextButton);
        timeLabel = text("", 13, SECONDARY);
        buttons.addView(timeLabel);
        transport.addView(buttons);
        progress = new SeekBar(this);
        progress.setContentDescription("Playback position");
        progress.setMax(1000);
        progress.setProgressTintList(ColorStateList.valueOf(ACCENT));
        progress.setThumbTintList(ColorStateList.valueOf(ACCENT));
        progress.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onStartTrackingTouch(SeekBar view) { seeking = true; }
            @Override public void onProgressChanged(SeekBar view, int value, boolean fromUser) {
                if (!fromUser || currentSong == null) return;
                timeLabel.setText(time(currentSong.duration() * value / 1000) + " / " + time(currentSong.duration()));
                if (!seeking) seek(value);
            }
            @Override public void onStopTrackingTouch(SeekBar view) {
                seeking = false;
                seek(view.getProgress());
            }
        });
        seeking = false;
        transport.addView(progress);
        root.addView(transport);
        updatePosition();
    }

    private void play(int index) {
        play(index, 0, false);
    }

    private void seek(int position) {
        if (currentSong == null || playback == null || currentSong.duration() <= 0) return;
        long at = currentSong.duration() * Math.min(999, position) / 1000;
        play(queueIndex, at, paused);
    }

    private void play(int index, long startMs, boolean startPaused) {
        if (jellyfin == null || index < 0 || index >= queue.size() || !visible || installing) return;
        stopPlayback();
        queueIndex = index;
        currentSong = queue.get(index);
        if (!startPaused && audioManager.requestAudioFocus(audioFocus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            playbackStatus = "Audio output is busy. Try Play again.";
            refreshPlayback();
            return;
        }
        int version = ++playbackVersion;
        playbackStatus = model.isFile() ? "Preparing stems…" : "Connecting to Jellyfin…";
        paused = startPaused;
        playback = new Playback(inference, jellyfin, currentSong, startMs, startPaused, model, mix, new Playback.Events() {
            @Override public void update(String message, boolean stems) {
                main.post(() -> {
                    if (version != playbackVersion) return;
                    playbackStatus = message;
                    stemReady = stems;
                    refreshPlayback();
                });
            }

            @Override public void finished(String error) {
                main.post(() -> {
                    if (version != playbackVersion) return;
                    stopPlayback();
                    if (error == null && queueIndex + 1 < queue.size() && visible) play(queueIndex + 1);
                    else {
                        playbackStatus = error == null ? "Finished" : error;
                        refreshPlayback();
                    }
                });
            }
        });
        refreshPlayback();
    }

    private void setPaused(boolean pause) {
        if (playback == null) return;
        if (!pause && audioManager.requestAudioFocus(audioFocus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return;
        paused = pause;
        playback.pause(pause);
        if (pause) audioManager.abandonAudioFocusRequest(audioFocus);
        refreshPlayback();
    }

    private void stopPlayback() {
        playbackVersion++;
        if (playback != null) playback.stop();
        playback = null;
        paused = false;
        stemReady = false;
        if (audioManager != null && audioFocus != null) audioManager.abandonAudioFocusRequest(audioFocus);
    }

    private void refreshPlayback() {
        if (jellyfin == null || trackLabel == null) return;
        trackLabel.setText(currentSong == null ? "Nothing playing" : currentSong.title()
            + (currentSong.artist().isEmpty() ? "" : " · " + currentSong.artist()));
        playbackStatusView.setText(paused ? "Paused" : playbackStatus);
        pauseButton.setText(playback == null || paused ? "Play" : "Pause");
        pauseButton.setEnabled(!queue.isEmpty() && !installing);
        previousButton.setEnabled(queueIndex > 0 && !installing);
        nextButton.setEnabled(queueIndex + 1 < queue.size() && !installing);
        progress.setEnabled(playback != null && currentSong != null && currentSong.duration() > 0);
        if (mixerOpen) {
            for (View control : stemControls) control.setEnabled(stemReady);
            importButton.setEnabled(!installing);
            refreshArtwork();
        }
    }

    private void updatePosition() {
        if (jellyfin == null || timeLabel == null || seeking) return;
        long at = playback == null ? 0 : playback.positionMs();
        long duration = currentSong == null ? 0 : currentSong.duration();
        timeLabel.setText(duration == 0 ? "" : time(at) + " / " + time(duration));
        progress.setProgress(duration == 0 ? 0 : (int) Math.min(1000, at * 1000 / duration));
    }

    private void selectModel() {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*");
        startActivityForResult(picker, PICK_MODEL);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_MODEL || result != RESULT_OK || data == null || data.getData() == null) return;
        stopPlayback();
        installing = true;
        playbackStatus = "Checking stem model…";
        refreshPlayback();
        Uri uri = data.getData();
        inference.execute(() -> installModel(uri));
    }

    private void installModel(Uri uri) {
        File pending = new File(getFilesDir(), "htdemucs.pending");
        String status;
        try {
            try (var input = getContentResolver().openInputStream(uri); var output = new FileOutputStream(pending)) {
                if (input == null) throw new IOException("Android could not open the model.");
                byte[] buffer = new byte[64 * 1024];
                long size = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    size += count;
                    if (size > 380L * 1024 * 1024) throw new IOException("Choose the four-stem model listed in the README.");
                    output.write(buffer, 0, count);
                }
            }
            try (Separator check = new Separator(pending)) {
                check.separate(new float[Separator.FRAMES * 2], Separator.FRAMES);
            }
            android.system.Os.rename(pending.getAbsolutePath(), model.getAbsolutePath());
            status = "Stem model ready. Play a song to start mixing.";
        } catch (Exception | LinkageError error) {
            status = "Model installation failed. " + message(error);
        } finally {
            if (pending.isFile()) pending.delete();
        }
        String nextStatus = status;
        main.post(() -> {
            if (isDestroyed()) return;
            installing = false;
            playbackStatus = nextStatus;
            if (jellyfin != null && mixerOpen) showApp(true);
            else refreshPlayback();
        });
    }

    private TextView libraryItem(String title, String description, Runnable action) {
        TextView item = text(description.isEmpty() ? title : title + "\n" + description, 16, TEXT);
        item.setMinHeight(dp(58));
        item.setPadding(dp(12), dp(8), dp(12), dp(8));
        item.setBackground(background(PANEL));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(5);
        item.setLayoutParams(params);
        item.setOnClickListener(view -> action.run());
        item.setFocusable(true);
        return item;
    }

    private SeekBar fader(String name, float gain, java.util.function.Consumer<Float> listener) {
        SeekBar bar = new SeekBar(this);
        bar.setContentDescription(name);
        bar.setMax(100);
        bar.setProgress(Math.round(gain * 100));
        bar.setProgressTintList(ColorStateList.valueOf(ACCENT));
        bar.setThumbTintList(ColorStateList.valueOf(ACCENT));
        bar.setMinHeight(dp(36));
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar view, int value, boolean fromUser) {
                if (fromUser) listener.accept(value / 100f);
            }
            @Override public void onStartTrackingTouch(SeekBar view) {}
            @Override public void onStopTrackingTouch(SeekBar view) {}
        });
        return bar;
    }

    private ScrollView scroll() {
        ScrollView view = new ScrollView(this);
        view.setFillViewport(true);
        return view;
    }

    private EditText field(String hint, int inputType) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setSingleLine();
        input.setInputType(inputType);
        input.setTextColor(TEXT);
        input.setHintTextColor(SECONDARY);
        return input;
    }

    private Button button(String title, Runnable action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(title);
        button.setTextColor(new ColorStateList(
            new int[][]{new int[]{-android.R.attr.state_enabled}, new int[0]},
            new int[]{0xff798982, ACCENT}));
        button.setMinWidth(0);
        button.setMinimumWidth(0);
        button.setPadding(dp(8), 0, dp(8), 0);
        if (action != null) button.setOnClickListener(view -> action.run());
        return button;
    }

    private TextView text(String value, int size, int color) {
        TextView label = new TextView(this);
        label.setTextColor(color);
        label.setTextSize(size);
        label.setText(value);
        return label;
    }

    private LinearLayout vertical() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout horizontal() {
        LinearLayout layout = new LinearLayout(this);
        layout.setGravity(android.view.Gravity.CENTER_VERTICAL);
        return layout;
    }

    private GradientDrawable background(int color) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setCornerRadius(dp(14));
        drawable.setColor(color);
        return drawable;
    }

    private void hideKeyboard(View view) {
        getSystemService(android.view.inputmethod.InputMethodManager.class)
            .hideSoftInputFromWindow(view.getWindowToken(), 0);
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private static String time(long milliseconds) {
        long seconds = milliseconds / 1000;
        return String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60);
    }

    private static String message(Throwable error) {
        String text = error.getLocalizedMessage();
        return text == null || text.isEmpty() ? "The request could not be completed." : text;
    }
}
