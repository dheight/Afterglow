# Live Fadr for Jellyfin

Live Fadr is a standalone Android music player with a four-stem mixer. Sign in to Jellyfin, browse albums, artists or songs, and choose a track to play its library list as a queue. Now Playing includes album artwork, seek, previous and next, and faders for vocals, drums, bass and other instruments. Each stem has level, mute and solo controls.

## Build

Open this folder as its own Android Studio project. It uses JDK 17, Gradle 8.11.1 and Android SDK 35, and targets devices running Android 9 or later.

```powershell
gradle :app:assembleDebug
```

The debug APK output path is `app/build/outputs/apk/debug/app-debug.apk`.

## Play and mix

1. Sign in with your Jellyfin server URL and normal user account. Use the final server address including any configured base path. Use HTTPS when connecting outside a private network.
2. Choose a song from the library. Jellyfin transcodes it to 44.1 kHz stereo PCM, so the Jellyfin account must be allowed to transcode audio. The app plays the original mix until a stem model is installed.
3. Download [`htdemucs_fp16weights.onnx`](https://huggingface.co/ipsilondev/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx), open **Now Playing → Install stem model**, and select the download. This is a one-time model import. Songs stream from Jellyfin.
4. Start a song. The stem controls become available after the first window is separated. Seeking starts a new stream and refills the stem buffer.

The [model](https://huggingface.co/ipsilondev/htdemucs-onnx) uses a 7.8-second stereo input window. The app performs inference on the phone, crossfades overlapping windows and mixes the buffered stems at playback time. It derives the Other stem from the original audio minus the other three stems so unity gains reconstruct the input and the mix stays aligned.

This first version pauses in the background. Android build, server interoperability, phone throughput and audible separation quality still need device verification. Continuous live mixing requires inference to finish each new window before its buffered audio is consumed.
