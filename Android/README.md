# Afterglow for Android

Open this directory as an Android Studio project. It contains the app and a standalone copy of the Afterglow renderer in `app/src/main/assets`.

The dashboard includes layouts, themes, Clock, Weather, Notes, Focus Timer, Stopwatch, To-do, and the original 2D Descend. The app saves notes, layout settings, and Descend progress on the device. Weather and city search use Open-Meteo and require internet access. Update Android System WebView before running the app.

The Android build is a standalone dashboard. Windows overlay shortcuts, desktop audio and capture, LAN device control, desktop integrations, and the 3D games are outside this build’s scope.

## Build a debug APK

Install JDK 17, Android SDK Platform 35, and Gradle 8.11.1. Set `ANDROID_HOME` to the installed SDK or let Android Studio configure `local.properties`. From this directory run:

```powershell
gradle :app:assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. Use Android Studio to run it on an emulator or a connected phone, or install it with `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
