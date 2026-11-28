# LiveFX v0.22.1 — acoustic Voice, Facial, and Gesture detection

LiveFX is a macOS-first livestream effects application designed to feed **TikTok LIVE Studio on Mac** directly. OBS is not part of the required workflow.

The app has two separate windows:

- **Control Panel:** session controls, TikTok event-connector controls, detection settings, manual effect buttons, and a readable event monitor.
- **Effects Output:** an internal preview of the final 9:16 composition. It is not intended to be captured by OBS or another screen-capture app.

The production integration must publish two macOS system devices: **LiveFX Camera** (virtual 9:16 camera) and **LiveFX Audio** (virtual input mixing microphone and LiveFX sounds/TTS). The user selects these devices inside TikTok LIVE Studio and starts the broadcast there.

## Start LiveFX on macOS

You only need Terminal and one short command.

1. Extract the ZIP file.
2. Open Terminal.
3. Type `cd ` (include the trailing space), drag the extracted project folder into Terminal, and press Enter.
4. Run:

   ```bash
   bash start
   ```

That's it. On the first run, the script checks Node.js and npm and installs project dependencies automatically if needed. It also checks that Electron and esbuild were prepared correctly; if a newer npm version skipped their install scripts, LiveFX repairs those two packages automatically. It then opens the Control Panel and Effects Output windows.

**Keep that Terminal window open while LiveFX is running.** The application runs in the foreground so startup messages and errors remain visible. To stop LiveFX from another Terminal window, navigate to the same project folder and run:

```bash
bash stop
```

No `chmod`, `.command` file, Windows batch file, or manual `npm install` is required. The project explicitly permits install scripts only for Electron and esbuild because they are needed to prepare the desktop runtime and build helper.

## Requirements

- macOS
- Node.js 20 or newer (npm included)
- Terminal (included with macOS)

Install Node.js once if it is not already installed: https://nodejs.org/

## Everyday use

- Start: `bash start`
- Stop from a second Terminal window: `bash stop`
- Or use **Start LiveFX**, **Stop LiveFX**, and **Quit application** in the Control Panel.
- The TikTok event connector remains disconnected until you explicitly click **Connect** in the Control Panel. This connector is separate from the camera/audio devices selected by TikTok LIVE Studio.

The `stop` script sends an authenticated request only to LiveFX on your own computer (`127.0.0.1`). It does not kill unrelated Node.js processes. The app then disconnects the connector, closes its shutdown endpoint, closes both windows, and quits Electron. The shutdown sequence is safe to request more than once.

## Control Panel lifecycle controls

- **Start LiveFX:** starts the application session without automatically connecting TikTok.
- **Stop LiveFX:** stops the active session and disconnects the connector, but leaves the Control Panel available so the session can be started again.
- **Quit application:** performs full graceful application shutdown and closes both windows.
- **TikTok Connect:** remains a separate, explicit action and is enabled only while the session is running.

## Current prototype behavior and limitations

- Opens a Control Panel and a separate Effects Output preview window.
- Includes a mock TikTok connector with explicit Connect/Disconnect controls.
- Includes sample event generation for viewer joins, comments, and aggregated likes.
- Includes live two-hand heart gesture detection. When both index fingertips meet above the joined thumbs, a glowing animated heart appears between the hands in the mirrored camera output and plays a short sound cue (cooldown-limited).
- Viewer join overlays display the supplied profile image when an avatar URL is present, with an initial-letter fallback.
- Includes a metadata-driven effect registry and an EffectService that validates and publishes effect triggers.
- The Evil Transformation now replaces the webcam background with a bundled cinematic inferno landscape. The scene animates with drifting smoke, a pulsing hell gate, moving flames, flowing lava highlights, and rising embers. Your camera image is segmented locally and composited in front of the scene; the red eyes and horns continue to track your face.
- The Control Panel unlocks a reusable EffectAudioEngine from the Start/effect click and plays a synthesized sound cue for every registered effect and the hand-heart gesture; the Output window uses a reusable EffectOverlay renderer for effect-specific visuals.
- Every effect definition owns its visual style, mandatory non-silent audio cue, overlay title, and duration. Adding an effect requires a registry entry and corresponding visual/audio treatment, not changes to IPC event routing. Dramatic Silence uses a quiet suspense sound rather than silence.
- Broadcasts typed effect events to both windows through Electron IPC.
- Keeps gift events represented in the domain contract, but does not activate gift triggers.
- Includes configurable comment text-to-speech in the Effects Output window, using installed macOS/Web Speech voices. A bounded queue, deduplication, speed/volume settings, and a test phrase are provided. TTS is disabled by default.
- Includes a configurable detection system with three independent methods: Voice (microphone acoustic patterns), Facial (camera), and Gesture (camera). The current catalog has 6 effect rules and 1 stop-only action. Voice detects a sustained AHHH yell, a strict six-pulse rhythmic evil laugh, and a hand clap; Facial detects combined Sad/Happy blendshapes; Gesture detects Thumbs Up and the Victory Sign stop gesture. Winner and Smart spoken-phrase effects have been removed.

**This build is not yet production-connected to TikTok LIVE Studio.** The `MockTikTokConnector` is a simulator; it does not receive real LIVE comments, viewers, likes, or gifts. The macOS virtual devices **LiveFX Camera** and **LiveFX Audio** are also pending implementation, so this prototype's preview window is not yet an input device that TikTok LIVE Studio can select. Replace the mock event adapter with a tested real connector behind `TikTokConnector`, and implement the system camera/audio devices as separate macOS services. Do not put connection logic in the UI.

The Evil Transformation effect uses on-demand face tracking to attach glowing red eyes and horns to the detected face, plus on-demand person segmentation to replace the camera background with a cinematic inferno landscape. The background artwork is bundled with LiveFX; its smoke, portal glow, edge flames, lava highlights, and embers animate in the Output renderer. Segmentation and scene compositing run locally; camera frames are not uploaded. The original camera remains visible until the first valid person mask is ready, and it returns automatically if the segmentation model fails. First-time use requires an internet connection to load the pinned MediaPipe Tasks Vision runtime/WASM and Google's selfie segmentation model. The demon effect keeps its local synthesized growl cue; that sound is an effect cue, not a live microphone voice changer. Comment TTS is implemented for normalized `comment.received` events. Live microphone pitch-shifting/deeper-voice output remains pending. The Control Panel includes a camera-framing slider (50–150%, default 100%; expanded in v0.16). Effect sounds are synthesized locally with Web Audio (not recorded sound assets or full music tracks).

## Architecture decisions

- Prefer composition, interfaces, and dependency injection over excessive inheritance. SOLID does not mean using inheritance everywhere; use polymorphism at boundaries where implementations genuinely vary.
- `TikTokConnector` is an adapter interface. The mock implementation can be replaced without changing the UI or event consumers.
- `EventBus` carries domain events between modules.
- `EffectRegistry` centralizes effect metadata. Each effect implementation should satisfy the `Effect` interface.
- Electron main process owns windows, IPC, application lifecycle, and the local shutdown endpoint.
- Renderer processes have no Node integration.
- Control Panel and Effects Output are independent renderer entry points.

## TikTok LIVE Studio target architecture

The intended production path is **LiveFX → macOS virtual devices → TikTok LIVE Studio → TikTok LIVE**. LiveFX does not broadcast the stream itself; TikTok LIVE Studio owns account access, encoding, and the Go LIVE action. The user selects **LiveFX Camera** for video and **LiveFX Audio** for audio in TikTok LIVE Studio.

The virtual camera must use Apple's modern Core Media I/O Camera Extension architecture (not a legacy DAL plug-in). It publishes the same composed 9:16 frames shown in the internal Effects Output preview. The virtual audio input must mix the selected microphone with effect sounds, music, TTS, and optional live voice processing. The raw microphone detector branch must remain isolated from the mixed broadcast output.

These system devices are **not implemented in v0.22.1**. A preview window is not a virtual camera, and ordinary app audio playback is not a virtual audio input. Device installation requires appropriate Apple signing/entitlements and explicit macOS user approval. See `AGENTS.md` → **TikTok LIVE Studio on macOS — mandatory production integration contract** for the implementation and acceptance criteria.

## Next implementation steps

1. Calibrate acoustic thresholds for claps, sustained yells, and evil laughter with real microphone samples on the target Mac; keep raw audio local and do not persist it.
2. Calibrate facial-expression and hand-gesture confidence thresholds under the actual camera framing, lighting, and iPhone/Mac camera choices.
3. Integrate the real TikTok connector behind `TikTokConnector` and publish normalized viewer, comment, like, and gift events. Keep explicit Connect/Disconnect controls.
4. Implement the macOS **LiveFX Audio** virtual input device, mixing the selected microphone, effect sounds/music, comment TTS, and optional live voice processing, with microphone-detector isolation and echo/feedback protection.
5. Improve viewer profile retrieval and gift-trigger mappings after the real connector provides verified event data.
6. Replace synthesized placeholder effect cues with licensed/owned audio assets and complete the remaining effect designs; every effect must keep a non-silent cue.
7. Implement the macOS **LiveFX Camera** virtual device using Apple's Core Media I/O Camera Extension architecture, publishing the canonical 9:16 compositor output directly to TikTok LIVE Studio.
8. Add signed installation, approval, update, and uninstall flows for both system devices, then validate device enumeration and preview inside the user's TikTok LIVE Studio installation.
9. Persist camera, detection, audio, and speech preferences between launches; expose output resolution and frame-rate settings for the virtual camera.


## v0.5 startup fix

- Electron main entry now points to `out/main/index.js`, matching electron-vite output.
- Renderer HTML inputs use absolute paths and resolve from the project root, avoiding the previous duplicated renderer path.
- The startup script verifies the Electron binary and esbuild helper and repairs their installation if needed.
- TikTok remains simulated; this release does not add a real TikTok connection.


## v0.5 startup fix

- Electron main entry now points to `out/main/index.js`, matching electron-vite output.
- Renderer HTML inputs use absolute paths and resolve from the project root, avoiding the previous duplicated renderer path.
- The startup script verifies the Electron binary and esbuild helper and repairs their installation if needed.
- TikTok remains simulated; this release does not add a real TikTok connection.


### Electron setup note (v0.5)

The startup script installs npm dependencies without running arbitrary package scripts, then explicitly invokes Electron's official installer to download the macOS Electron binary and verifies that the executable launches before starting LiveFX. This avoids the missing-binary `Electron uninstall` failure when npm skips install scripts.


## Contributor instructions

See `AGENTS.md` in the project root for architecture boundaries, product constraints, coding-agent workflow, and documentation update rules.


## v0.7 Electron startup repair

The `bash start` launcher runs Electron's npm post-install through `npm rebuild electron --foreground-scripts` when the native macOS binary is missing. It then resolves and verifies the actual Electron executable before launching the development server. If installation fails, the installer output and diagnostic paths are shown instead of a generic error.


## v0.8 Electron installation safeguard

The launcher clears Electron's binary-download skip flags, runs the official post-install, and verifies that the actual executable exists. If npm reports success without producing the binary, it retries the official installer directly and prints diagnostics if the binary is still missing.


## v0.9 Node 26 compatibility fix

Electron 34's older ZIP extractor can silently stop partway through installation on newer Node.js releases. The project pins `yauzl` to 3.3.1 specifically under Electron's `extract-zip` dependency and checks that version before installing Electron. Extract this release into a new folder so npm installs the updated dependency tree.


### Renderer entry paths

The renderer root is `src/renderer`. Its HTML entry points load `/control.tsx` and `/output.tsx`; do not prefix these paths with `/src/renderer`.


## Manual applause and webcam preview (v0.10)

Start the LiveFX session from the Control Panel. The Output window then requests camera access and displays the webcam feed if macOS grants permission. The preview is mirrored and uses video only; LiveFX does not request microphone access for this feature. If permission is denied, use the retry button and check **System Settings → Privacy & Security → Camera**.

Click **Aplausos** in the Effects library to trigger the applause animation in the Output window and a locally synthesized clap sound from the Control Panel. The other effect buttons still trigger their existing basic effect events; their full visuals and sound designs are not implemented yet.

To release the webcam, click **Stop LiveFX** or quit the application.


### v0.10.1 — reliable applause retriggering

The applause audio now reuses a single Web Audio context and unlocks/resumes it directly in the click gesture before IPC work begins. Repeated effect events carry unique trigger IDs so the Output animation restarts reliably on every click, including consecutive clicks of the same effect.


### v0.11 modular effects engine

- Effect definitions now include a visual theme, audio cue, overlay title, and individual duration. `EffectRegistry` remains the single metadata source shared by both renderers.
- `EffectService` validates effect requests, creates unique trigger IDs, and publishes domain events. IPC callers do not implement effect behavior.
- At the v0.11 release, `EffectAudioEngine` centralized synthesized Web Audio cues and the dramatic pause had no sound; v0.13 supersedes that behavior with a required suspense cue.
- `EffectOverlay` centralizes visual presentation and selects an effect-specific treatment from the registry definition. Each effect trigger uses a unique key so consecutive triggers restart the animation.
- TikTok remains simulated. Gift-trigger automation, real music/audio assets, camera tracking, and custom effect editing are not included.


### v0.12 hand gesture tracking

- Added `HandGestureTracker` service in `src/renderer/services/hand-gesture-tracker.ts`. It uses MediaPipe Tasks Vision Hand Landmarker in VIDEO mode with two hands and CPU delegate.
- Recognizes the two-hand heart pose when both index fingertips meet above the joined thumb tips. The effect is positioned at the midpoint between the fingertip pairs in mirrored preview coordinates, smoothed over time, and removed after a short detection grace period.
- Tracking runs only while the camera session is active and is disposed when the session stops or the output renderer closes. Camera video is processed locally.
- MediaPipe's pinned JavaScript bundle/WASM and official hand model are currently loaded from jsDelivr and Google Cloud Storage at runtime. The first use requires internet access. Tracking failure does not stop the webcam preview; the Output window reports a tracking status.
- Viewer join cards now use `avatarUrl` when supplied by the event and fall back to an initial when no image is available. The mock connector does not currently provide real viewer events or avatar URLs.
- At the v0.12 release, face tracking/evil transformation was still pending. v0.13 adds the face-tracked visual transformation. Comment TTS, microphone voice commands, real TikTok connection, and production sound/music assets remain pending.


### v0.13 — modular audio contract, camera framing, and Evil Transformation

- Added a Control Panel camera-framing slider (60–100%, default 80% at the v0.13 release). The selected zoom is stored by the Electron main process and broadcast to the separate Output window. A blurred camera layer fills portrait output behind the sharp, contained foreground camera image.
- Added the registered `demon-transformation` effect. It lazily loads MediaPipe Face Landmarker while active, then anchors red eye glows and horns to the detected face while the overlay adds a hellfire atmosphere. Tracking stops when the effect duration expires or the camera stops.
- All effect definitions now require a non-silent sound cue. The dramatic-silence effect uses a quiet suspense tone; the demon effect uses a low synthesized growl/sting.
- The two-hand heart gesture now sends a cooldown-limited event to the Control Panel audio engine and plays a short heart sound once per gesture, not on every video frame.
- Live microphone pitch-shifting/deeper-voice output is still pending. The current demon audio is an effect sting, not processed live speech. TikTok remains simulated; TTS and microphone voice commands remain pending.


### v0.14 — animated inferno background replacement

The Evil Transformation no longer only adds a red tint to the webcam image. When activated, it loads the MediaPipe Image Segmenter and locally isolates the person from the camera background. A dedicated canvas places the person over bundled high-detail 9:16 inferno artwork. The background has slow cinematic drift, drifting smoke, a pulsing portal glow, animated edge flames, moving lava filaments, and floating embers. The person's live image remains mirrored and follows the existing camera-framing slider; the face-tracked horns and eye overlays remain a separate layer.

The effect displays an inferno status in the Output window. The normal camera remains visible during model loading and is restored if segmentation fails. Segmentation runs at a throttled rate while the background animation renders at up to 30 FPS. The segmentation model and MediaPipe runtime are downloaded on first activation and then processed locally. The existing demon sound cue remains part of the shared effect audio engine.


### v0.15 — selectable Mac and iPhone cameras (Continuity Camera)

The Control Panel now includes a **Camera source** selector. LiveFX enumerates macOS video inputs after camera permission is granted and shows available inputs in the selector. When Apple's Continuity Camera feature exposes an iPhone to macOS, it appears as a regular camera input (usually with “iPhone” in its device label); choose it to switch the Output window to the iPhone rear camera. No separate iPhone app, custom wireless protocol, or microphone input is used.

Camera discovery and stream acquisition are isolated in `src/renderer/services/camera-device-service.ts`. The Output renderer publishes sanitized camera labels/IDs through the typed preload bridge to the main process, which relays the list to the Control Panel. Selecting an input updates main-process selection state and asks the Output renderer to replace its active stream. The hand tracker, face tracker, and inferno background renderer restart against the new video element stream. The default selection uses macOS's default camera. If the selected iPhone disconnects, LiveFX reports the loss and allows the user to choose the default or another available camera; it does not silently switch devices.

For Apple's Continuity Camera, use a supported iPhone (iPhone XR or later with iOS 16 or later) and a Mac running macOS Ventura 13 or later. Sign in to the same Apple Account with two-factor authentication, enable Wi-Fi and Bluetooth on both devices, keep them near each other, and enable **Settings → General → AirPlay & Continuity → Continuity Camera** on the iPhone. Mount the iPhone securely with its rear cameras facing you; Apple recommends it be locked and stable. Continuity Camera can connect wirelessly or by a trusted USB cable. See [Apple's Continuity Camera guide](https://support.apple.com/en-us/102546) for the current requirements and troubleshooting.

LiveFX requests video only (`audio: false`). The iPhone camera is not selected automatically: choose it explicitly in the Control Panel. Device labels may not appear until the user has granted camera permission and the camera stream has started. Use **Refresh list** after mounting, connecting, or waking the iPhone.


### v0.16 — iPhone portrait output and zoom range

The Control Panel camera zoom control spans 50–150% (default 100%). The same software framing value is applied to the camera preview, heart and face overlay coordinates, and the demon background composite. The iPhone feed is unmirrored; the Mac front camera remains mirrored. No microphone input is requested.

### v0.18 — native Continuity Camera wide-angle framing (superseded by v0.19)

Apple documents Continuity Camera as exposing the iPhone's rear-facing wide-angle camera to macOS apps. It is presented as one camera input, not three independently selectable macro/ultra-wide/telephoto devices. LiveFX therefore does not claim to select among the iPhone's three physical lenses. See [Apple's Continuity Camera developer documentation](https://developer.apple.com/documentation/avfoundation/supporting-continuity-camera-in-your-macos-app).

The previous v0.16 implementation requested a forced 9:16 `crop-and-scale` track. That can create a very tight center crop from the native camera image and make the picture look like it is coming from a macro or telephoto lens. v0.18 removes that source-level crop for iPhone devices and allows Continuity Camera to negotiate its native format. If the track exposes a native `zoom` capability, LiveFX makes a best-effort request for 1×; if not, it keeps Apple's default rear wide-angle feed. The existing 50–150% LiveFX zoom remains a separate software framing control.

LiveFX preserves the complete native camera frame in a sharp `object-fit: contain` foreground while a separate blurred copy fills the 9:16 Output canvas. This avoids a second crop that could make the iPhone image look unnaturally close. Heart/face overlays and the inferno person composite use the same contained-frame geometry. The output status identifies the iPhone wide-camera feed and its actual negotiated orientation. Apple notes that portrait phone orientation can have a more zoomed-in field of view than landscape orientation; for the widest framing, compare both physical orientations and use the LiveFX zoom-out slider as needed. A real iPhone/Continuity Camera test is still required to confirm the native stream format and whether macOS exposes a controllable 1× zoom capability on a particular model.


## Comment voice / TTS (v0.17)

The Control Panel includes a **Read LIVE comments aloud** section. Enable it to speak incoming `comment.received` events through the system's Web Speech voices. Automatic voice selection prefers Spanish and falls back to the macOS/Electron default voice. You can also select a specific installed voice, adjust speaking speed and volume, and use **Test voice** to hear a Spanish sample sentence.

To test the pipeline before a real TikTok adapter is connected:

1. Run `bash start` and click **Start LiveFX**.
2. Enable **Comment voice** in the Control Panel.
3. Click **Test voice** to confirm speech output.
4. Click **Generate sample events**. The sample comment should be read aloud.

The Output renderer owns speech playback. The queue holds at most six pending comments, each comment is limited to 240 characters, identical username/comment pairs are deduplicated for 12 seconds, and the oldest pending comment is dropped when the queue is full. Stop LiveFX cancels the current utterance and clears the queue. Speech settings are currently kept in memory for the application session and reset to defaults after quitting.

**Important:** the TikTok connector in this version is still a simulator. TTS is connected to the common comment-event pipeline, but real TikTok comments will not arrive until the real connector is integrated. When the virtual audio device is implemented, select **LiveFX Audio** as the microphone/audio source in TikTok LIVE Studio. This version does not yet publish that virtual device.


### v0.19 — TikTok-native 9:16 portrait output

The Effects Output window is now explicitly a vertical 9:16 content canvas (540×960 by default) and maintains that ratio when resized on macOS. The sharp camera feed fills the portrait canvas with `object-fit: cover`: no blurred duplicate-camera side fill, no letterboxed landscape presentation, no stretching, and no artificial background in the normal camera mode. The source camera still negotiates its native dimensions; LiveFX performs one consistent render-time crop into the portrait output instead of requesting `resizeMode: crop-and-scale` from Continuity Camera.

The camera zoom remains a software framing control (50–150%). At 100%, the native source is cropped only as needed to fill the 9:16 viewport. Zooming above 100% crops further. Zooming below 100% can reveal black around the image because the physical camera's field of view cannot be widened by software; it does not synthesize an ultra-wide lens or reintroduce blurred side-fill. For the most natural iPhone look, mount the phone upright and keep zoom near 100%. Continuity Camera does not expose independent selection of the iPhone's three physical rear lenses.

Operational camera/tracking/inferno status badges have been removed from the captured Output scene so they do not appear on TikTok. Intentional viewer cards, hand-heart graphics, and effect overlays remain. Heart tracking coordinates, demon face anchors, and the inferno person composite now use the same `cover` crop geometry as the visible camera feed.

Historical v0.19 output was tested as an OBS-captured portrait window. That delivery method is no longer the product target. The current target is a 1080×1920 (9:16) LiveFX Camera system device selected directly in TikTok LIVE Studio. The virtual camera is pending implementation and must be validated with the user's Continuity Camera stream and TikTok LIVE Studio preview.


## Historical: microphone phrase commands (v0.20–v0.21; removed in v0.22.0)

> This section documents an older implementation only. Do not use it as current setup guidance: v0.22 removed spoken-phrase recognition, Winner/Smart triggers, the phrase matcher/router, and the Apple Speech dependency. Current microphone detection is acoustic-only; it does not transcribe speech or request Speech Recognition permission. See the current Detection system section below.

Historical v0.20 behavior: the Control Panel exposed an opt-in **Control effects with your voice** section with Spanish/English selection and spoken phrase commands. That interface and phrase-recognition feature were removed in v0.22.0. The current v0.22.1 Control Panel offers acoustic Voice detection, not spoken commands.

Historical v0.20–v0.21 implementation: spoken phrase commands used `native/macos/LiveFXSpeechHelper.swift`, Apple's AVFoundation and Speech frameworks, and a transcript router. That helper was replaced in v0.22.0 by `native/macos/LiveFXMicrophoneHelper.swift`, which uses AVFoundation only to send acoustic features (never raw audio or transcripts) to the detection pipeline. See the current Detection system section for actual behavior.

The v0.20 release originally exposed the following allow-listed voice phrases. v0.21 retained Winner and Smart as spoken-phrase rules. All of these phrase triggers were removed in v0.22.0; the examples below are retained only as historical release notes:

| Effect | Spanish phrase | English phrase |
|---|---|---|
| Applause | Aplausos | Applause |
| Party | Fiesta | Party |
| Crickets | Qué aburrido | How boring |
| Victory | Tenemos ganador | We have a winner |
| Horror | Qué miedo | How scary |
| Fire | Fuego | Fire |
| Ice | Frío, frío | Ice |
| Dramatic silence | Silencio | Silence |
| Evil transformation | Modo demonio | Demon mode |

Historical v0.20–v0.21 implementation: the former helper requested on-device recognition only, selected an available Spanish locale, and did not fall back to a cloud recognizer. These recognition details no longer apply to the current AVFoundation-only helper.

Historical v0.20–v0.21 behavior: phrase matching used token boundaries, stable utterance IDs, partial transcripts, and a short debounce/cooldown to control duplicate activations. Those matcher/router details and tests were retired with spoken-phrase recognition in v0.22.0. The current system does not accept speech transcripts.

Historical v0.20–v0.21 setup note: that older helper needed Apple's Swift compiler, microphone and Speech Recognition permissions, and an on-device language model. The current v0.22+ microphone helper uses AVFoundation acoustic features only and does not request Speech Recognition permission.


### v0.20.1 — Swift helper SDK fix

Fixed native voice-helper compilation on Macs where `xcrun --find swiftc` locates the compiler but it cannot infer the active macOS SDK. The build script now resolves and explicitly supplies the SDK path with `-sdk`. Compiler/SDK absence and compilation failures are reported accurately. Voice recognition remains optional: a helper build failure does not prevent the rest of LiveFX from starting, but the error is no longer hidden behind a success exit code.


### v0.20.2 — commands embedded in sentences

Voice commands now work when the listed command phrase appears inside a normal sentence, not only when spoken by itself. Examples include `por favor, aplausos para todos`, `quiero un poco de fuego`, and `cuando diga modo demonio, actívalo`. Matching still uses the allow-listed command phrases with word boundaries, so partial word matches do not trigger effects. If one utterance contains multiple command phrases, LiveFX triggers the earliest one.


### v0.20.3 — prevent repeated triggers from one spoken command

Fixed duplicate effect activations caused by macOS Speech sending repeated partial/final transcripts for the same spoken utterance. The native helper attaches a stable utterance ID to each pause-delimited speech utterance. The main-process router consumes each utterance ID at most once. Dedupe history is bounded and cleared when the microphone session stops or the language changes.


### v0.20.4 — improve voice-command timing and ordering

- Changed the native Speech request task hint from `.confirmation` to `.dictation` because commands are supported inside full natural-language sentences, not only short yes/no-style phrases.
- The Swift helper uses the natural-speech/dictation hint and streams partial transcription updates for the current pause-delimited utterance. A stable ID and monotonically increasing sequence are attached to every update. Small first-segment timestamp revisions (up to 500 ms) are treated as the same utterance; callbacks that move backwards beyond that tolerance are discarded.
- Every helper utterance carries both a stable ID and a monotonically increasing sequence number across recognition-task rotations. The main-process router discards any callback whose sequence is older than the newest one already seen, preventing stale previous speech from replacing a newer effect.
- The main-process router uses one 280 ms command-stability debounce. It triggers as soon as the command candidate is stable, including when the command appears near the beginning of a longer sentence. Each utterance is consumed once.
- Reduced the secondary per-effect safeguard from 4.5 seconds to 350 ms. The utterance ID/sequence are the primary duplicate controls; the old cooldown could suppress a deliberate repeat of the same effect for several seconds.
- The helper still requests on-device recognition only and does not store or log microphone audio or arbitrary transcripts.

Historical note: the v0.20.4 phrase-router tests were removed when spoken-phrase recognition was retired in v0.22.0. The current microphone helper uses AVFoundation acoustic features only; validate its real microphone behavior on macOS.


## Detection system (v0.22.1)

LiveFX has three independent detection methods. Start the session before enabling any method. The methods are opt-in and initially off.

| Method | Category | Trigger | Effect behavior |
|---|---|---|---|
| Voice · microphone | Plays indefinitely | Sustained powerful “AHHH!” yell | Super Saiyan stays active until Victory Sign |
| Voice · microphone | Plays indefinitely | Strict rhythmic evil laugh: at least six strong, voiced bursts with consistent timing | Evil Transformation stays active until Victory Sign |
| Voice · microphone | Plays for a few seconds | Sharp hand clap | Applause · 2.6 seconds |
| Facial · camera | Plays for a few seconds | Bilateral frown + raised inner brows + supporting tension | Sad · 3.0 seconds · oversized crying eyes and sad music bed |
| Facial · camera | Plays for a few seconds | Bilateral broad smile + raised cheeks | Happy · 3.0 seconds · large animated smile on your face |
| Gesture · camera | Start Effects | Thumbs Up | Thumbs Up · 2.4 seconds |
| Gesture · camera | Stop Effects | Victory Sign facing the camera | Stops all active indefinite Voice effects; starts nothing |

Voice detection requests microphone permission. It is acoustic-only: the native macOS helper uses AVFoundation to compute RMS, peak, and zero-crossing metrics, then sends only those values to the main process. It does not transcribe speech, request Speech Recognition permission, or send audio to a cloud service. Winner and Smart spoken-phrase triggers have been removed.

Evil Transformation requires at least six separate high-energy voiced pulses: RMS ≥ 0.14, zero-crossing rate 0.055–0.17, crest factor ≤ 2.6, pulse length 95–160 ms, gaps 55–145 ms, intervals ≤ 290 ms, and mean interval deviation ≤ 28 ms. Its confidence gate is 0.97 and cooldown is 12 seconds. Ordinary speech, fewer pulses, and irregular bursts are covered by negative synthetic tests. These are acoustic heuristics rather than semantic laugh recognition and still need calibration with the actual microphone and room acoustics.

Happy uses bilateral smile scores (at least 0.58 per side, average 0.68) plus bilateral cheek activation (at least 0.16 per side, average 0.22). Its face-anchored grin is 1.9 times the tracked mouth width. Sad uses bilateral frown scores (at least 0.22 per side, average 0.30), raised inner brows ≥ 0.22, and supporting lip/brow tension ≥ 0.12. It overlays crying eyes at 1.8 times the tracked eye width, animated tears, and a synthesized D-minor pad with a descending melody for about 2.9 seconds. Both effects require stable expressions and last three seconds; each retains its mandatory non-silent cue.

Facial and Gesture detection have independent Control Panel toggles and use the selected camera. Face and hand analysis run locally after MediaPipe runtime/model files are downloaded on first use. Detection rules, confidence thresholds, stability windows, durations, and cooldowns are configured in `src/shared/detection-config.ts`. The Victory Sign is exclusively a stop action for all registered indefinite Voice effects.

Run the focused test suite from the project folder:

```bash
npm run test:detection-system
```

The automated tests use synthetic microphone metrics and representative facial/hand landmarks. They do not replace calibration with the actual Mac microphone, camera, lighting, and MediaPipe runtime.


### v0.22.0 changes (initial release; superseded by v0.22.1)

- Removed Winner and Smart spoken-phrase effects and removed the obsolete phrase-matching/router modules. Microphone Voice detection now recognizes only acoustic patterns (clap, sustained yell, strict evil laugh); it does not transcribe speech. The native app helper is now `LiveFXMicrophoneHelper` and links AVFoundation without the Speech framework.
- Evil Transformation requires six high-energy, voiced laugh bursts with tight duration, gap, zero-crossing, crest-factor, and timing consistency checks. Synthetic negative tests cover normal-volume speech, fewer bursts, and irregular bursts. These acoustic heuristics still require calibration on the target Mac.
- Happy now overlays a large face-tracked cartoon grin. Sad overlays oversized animated crying eyes with falling tears and a short synthesized melancholic music bed. Both expressions use combined facial blendshapes, configurable stability/confidence, and a 3-second lifetime.
- The current detection catalog contains 7 rules (6 effects plus the Victory Sign stop-only action): 3 Voice, 2 Facial, and 2 Gesture.
- `AGENTS.md` is updated with the mandatory sound, detection, privacy, and modularity rules.


### v0.22.1 facial and acoustic tuning (current release)

- Happy and Sad now read their per-feature blendshape thresholds from the facial rules in `src/shared/detection-config.ts`; the registry validates that thresholds match the expression and remain in the 0–1 range. Happy requires a bilateral smile and bilateral raised cheeks. Sad requires a bilateral frown, raised inner brows, and supporting lip/brow tension. A single-sided mouth movement does not qualify. Both classifier results meet the configured confidence gate once their configured feature thresholds are satisfied.
- The Happy effect uses a larger face-tracked grin (1.9× mouth width). Sad uses oversized crying eyes (1.8× eye width), animated tears, and a short synthesized D-minor pad with a descending melody. The music lasts about 2.9 seconds and the visual reaction lasts 3 seconds.
- Evil Transformation has stricter acoustic gates: RMS ≥ 0.14, zero-crossing rate 0.055–0.17, crest factor ≤ 2.6, six 95–160 ms voiced pulses, 55–145 ms gaps, intervals ≤ 290 ms, and interval deviation ≤ 28 ms. Confidence gate: 0.97; cooldown: 12 seconds. These are conservative acoustic heuristics, not semantic laugh recognition; actual microphone calibration remains necessary.
- The catalog remains 7 detection rules (6 effect rules plus the Victory Sign stop-only action). Winner and Smart remain removed.


## Production target correction (TikTok LIVE Studio on Mac)

The original OBS-capture target is superseded. Do not add OBS as a dependency or instruct the user to capture the Effects Output window. The production integration must expose `LiveFX Camera` through a macOS Core Media I/O Camera Extension and `LiveFX Audio` through a supported Core Audio virtual input device. TikTok LIVE Studio selects these system devices and handles the broadcast. These drivers are future work in v0.22.1; the current Output window is only a local preview and the TikTok connector is still simulated. See `AGENTS.md` for the full contract and Apple developer references.
