# Afterglow for Android

Open this directory as an Android Studio project. It contains the app and a standalone copy of the Afterglow renderer in `app/src/main/assets`.

The dashboard includes 33 widgets. Browse public weather, news, market, radio, space, air traffic, and RedGIFs feeds. Use the local calendar and everyday tools offline. Descend includes the 2D game and 3D campaign and arena, and Prototype Arcade has on-screen movement and action buttons. The dashboard stacks widgets on compact screens and uses two columns on wider screens. Update Android System WebView before running the app.

Calendar events, notes, layouts, and Descend progress are saved on the device. The public feeds need internet access. Internet radio and scanner playback require direct HTTPS streams. Live Fadr is a separate app. The Android dashboard does not include Windows overlay shortcuts or desktop integrations.

## Build a debug APK

Install JDK 17, Android SDK Platform 35, and Gradle 8.11.1. Set `ANDROID_HOME` to the installed SDK or let Android Studio configure `local.properties`. From this directory run:

```powershell
gradle :app:assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. Use Android Studio to run it on an emulator or a connected phone, or install it with `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
