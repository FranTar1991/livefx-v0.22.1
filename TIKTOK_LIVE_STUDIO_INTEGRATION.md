# LiveFX → TikTok LIVE Studio on macOS

## Product decision

LiveFX is a source/effects application. TikTok LIVE Studio on the user's Mac is the only intended broadcast application. OBS is not part of the required product workflow.

The final workflow is:

1. LiveFX captures the selected camera (including iPhone Continuity Camera), microphone, and local effect inputs.
2. LiveFX renders the complete 9:16 portrait composition and creates a broadcast audio mix.
3. macOS exposes two system devices: **LiveFX Camera** and **LiveFX Audio**.
4. The user selects those devices inside TikTok LIVE Studio.
5. TikTok LIVE Studio handles TikTok authentication, encoding, and Go LIVE.

LiveFX must not automate TikTok LIVE Studio's UI or own TikTok credentials.

## Video device architecture

Use Apple's Core Media I/O Camera Extension architecture. Apple recommends Core Media I/O extensions over legacy DAL camera plug-ins, and documents camera extensions as system extensions bundled in a host app.

Video path:

`Camera input → orientation/format normalization → 9:16 compositor → timestamped frame transport → LiveFX Camera CMIO extension → TikTok LIVE Studio`

Requirements:

- Stable device name: `LiveFX Camera`.
- Publish the canonical composed frame, not a screenshot of a LiveFX window.
- The Effects Output window is only a local preview of the same canonical compositor output.
- Preserve 9:16 aspect ratio, portrait orientation, timestamps, frame pacing, color format, and configured output resolution/FPS.
- Bundle the camera extension in the signed LiveFX app. Configure System Extension and App Groups capabilities/entitlements as required by Apple's docs.
- Use App Group IPC/shared memory or another documented safe transport between host and camera extension. The camera extension must not depend on a visible renderer window remaining onscreen.
- Provide extension install/approval/update/uninstall and activation-status UI. Handle user denial, restart, sleep/wake, and extension failure safely.
- Do not use legacy DAL plug-ins, kernel extensions, undocumented injection, or instructions that disable SIP.

## Audio device architecture

Use a supported Core Audio virtual-device implementation. Apple's Core Audio documentation includes an Audio Server Driver Plug-in sample for publishing a virtual audio device. Evaluate current supported signing and installation requirements before shipping.

Audio path:

`Physical microphone → raw input branch → acoustic detector`

and separately:

`Physical microphone + effect SFX + effect music + comment TTS + optional voice processing → LiveFX broadcast mixer → LiveFX Audio virtual input → TikTok LIVE Studio`

Requirements:

- Stable virtual input name: `LiveFX Audio`.
- Expose microphone, effects/music, TTS, and master gain/mute controls.
- Keep raw microphone analysis isolated from the mixed broadcast output so effects/TTS cannot digitally trigger voice detection.
- Provide a monitor route and explicit monitoring controls. Avoid feeding the virtual mix back into the physical microphone. Recommend headphones; do not claim guaranteed acoustic echo cancellation unless measured and implemented.
- Handle sample-rate/channel changes, device removal, sleep/wake, start/stop, and app quit.
- Package a signed installer and clean uninstaller. Do not ask users to disable SIP or install untrusted driver bundles.

## TikTok LIVE Studio setup and acceptance test

After both devices are installed and approved:

1. Open TikTok LIVE Studio.
2. Select `LiveFX Camera` as the video/camera source.
3. Confirm the preview is vertical 9:16 and matches the LiveFX Effects Output preview.
4. Select `LiveFX Audio` as the microphone/audio source.
5. Speak into the selected mic and verify the TikTok LIVE Studio meter moves.
6. Trigger a manual effect and verify its sound reaches the TikTok LIVE Studio meter without double-monitoring or feedback.
7. Run the platform's practice/private test mode if available before a public broadcast.
8. Start the actual broadcast manually in TikTok LIVE Studio.

A successful LiveFX preview does not prove that TikTok LIVE Studio can enumerate the virtual devices. Acceptance requires selecting and previewing both devices inside the user's actual TikTok LIVE Studio installation on macOS.

## Separate TikTok event connector

The TikTok event connector is not the camera/audio transport. `TikTokConnector` remains a separate adapter for viewer joins, comments, likes, gifts, and related events. The current `MockTikTokConnector` is only a simulator. Do not claim real LIVE events until a real connector is integrated, its source/license/behavior have been reviewed, and live events have been tested.

## Apple references

- Core Media I/O: https://developer.apple.com/documentation/coremediaio
- Creating a camera extension with Core Media I/O: https://developer.apple.com/documentation/coremediaio/creating-a-camera-extension-with-core-media-i-o
- Core Audio: https://developer.apple.com/documentation/CoreAudio
- Creating an Audio Server Driver Plug-in: https://developer.apple.com/documentation/CoreAudio/creating-an-audio-server-driver-plug-in

## Current status (v0.22.1 source baseline)

- The internal 9:16 Effects Output preview and camera/effect composition exist.
- A macOS system-level `LiveFX Camera` device does **not** exist yet.
- A macOS system-level `LiveFX Audio` virtual input does **not** exist yet.
- The TikTok event adapter is still simulated.
- Therefore v0.22.1 is a prototype, not yet a complete TikTok LIVE Studio production pipeline.
