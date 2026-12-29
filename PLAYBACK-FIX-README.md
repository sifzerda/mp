# Music Player — previous-track playback reliability patch

Target: the supplied Expo SDK 58 / React Native Track Player 4.1.2 project.

## Install
Extract the ZIP into C:\mp, preserving the src/services and tests directories.
Overwrite audioService.js and playbackService.js. playbackTransport.js and
the test file are new. No dependency or Android Gradle changes are required.

## Changes
- Previous pauses active/intended playback before inspecting the active index and position.
- It seeks to zero on the first track or when more than three seconds have elapsed,
  otherwise selects the exact preceding queue entry at zero.
- It restores play intent rather than testing whether the engine is currently Playing.
- Notification / headset controls use the same command serialization within the JS
  runtime, without reinitializing the native player.
- Manual Next and queue-selected tracks specify the initial position explicitly.
- Native playback errors log their code without track names or file paths.

This is a targeted mitigation, not a proven native audio decoder fix. The
native engine may still encounter a device-specific audio-output problem. The
brief pause/resume during Previous may introduce a small audible gap.

## Automated test
From C:\mp, with Node.js 22+:
    node --test tests/playbackTransport.test.mjs

Eight mocked tests passed in the review environment (Node 24). The JavaScript
files passed node --check. Expo lint and TypeScript checks could not run there
because project dependencies were absent/unavailable. No Android build or
physical-device audio test was performed.

## Device regression test
1. Install/run the updated app on the same Android device.
2. Play X and wait for its natural completion into Z.
3. Wait until Z has played more than 3 seconds.
4. Press Previous; confirm Z restarts.
5. Press Previous again before Z reaches 3 seconds; confirm X starts audibly.
6. Repeat 15–20 times with different tracks, including the original problem
   tracks, and test the notification controls as well.
7. Also confirm paused Previous remains paused, and next/queue controls work.

If the sound is still missing, note if the progress counter keeps advancing,
which format the file is (MP3, FLAC, etc.), whether headphones/Bluetooth are
connected, and whether pause then play alone restores audio.

Capture native Android logs via PowerShell with ADB and USB debugging enabled:
    adb logcat -c
    adb logcat -v threadtime > "$HOME\Downloads\music-player-playback-log.txt"

Reproduce the issue, then press Ctrl+C. The log can contain private device and
media information; review it/redact unrelated sensitive content before sharing.
