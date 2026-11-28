# AGENTS.md — LiveFX

## Purpose

LiveFX is a macOS-first desktop application for livestream effects. The current repository is an early Electron + React + TypeScript prototype. Keep the project easy for a non-developer to start and operate.

This file is the working guide for Codex, Gemini, and human contributors. Read it before changing code.

## Product requirements that must be preserved

- The supported development platform for this phase is macOS. Do not add Windows `.bat` launchers or Windows-only setup steps.
- The normal startup flow must remain simple: open Terminal in the project folder and run `bash start`.
- The normal CLI shutdown flow is `bash stop` from another Terminal window.
- Do not require the user to run `chmod`, manually install npm dependencies, or execute a sequence of setup commands.
- Keep two separate windows:
  - **Control Panel:** controls, connection actions, settings, and a concise event monitor.
  - **Effects Output:** clean internal preview of the final portrait composition; it is not a window that users should capture with OBS or another screen-capture application.
- The production destination is **TikTok LIVE Studio on macOS**. Do not design the product around OBS, OBS scenes, OBS Virtual Camera, or OBS audio routing.
- LiveFX must publish a system-level virtual camera named **LiveFX Camera** that TikTok LIVE Studio can select as an ordinary camera source. The app's internal Effects Output window is only a preview of the same canonical composition.
- LiveFX must publish a system-level virtual audio input named **LiveFX Audio** that TikTok LIVE Studio can select as its microphone/audio source. It must contain the selected physical microphone plus LiveFX effect sounds, music, TTS, and any enabled live voice processing, with independent level controls and safe monitoring.
- TikTok LIVE Studio owns TikTok account authentication, stream setup, encoding, and the actual Go LIVE action. LiveFX does not log in to TikTok LIVE Studio, inject into its UI, or transmit the livestream itself. The user selects LiveFX Camera and LiveFX Audio in TikTok LIVE Studio and starts the broadcast there.
- Starting LiveFX must not automatically connect to TikTok. The user explicitly clicks **Connect** in the Control Panel.
- Keep user-facing workflows straightforward. Prefer sensible defaults, clear labels, and safe recovery over exposing technical complexity.
- Do not claim that a feature works unless it is implemented and verified.

## Current implementation — verified from this repository

- Electron main process creates the Control Panel and Effects Output windows.
- React renderer entry points are `src/renderer/control.html` and `src/renderer/output.html`.
- Because electron-vite uses `src/renderer` as the renderer root, the HTML entry scripts must use root-relative paths `/control.tsx` and `/output.tsx` (not `/src/renderer/...`). Keep these paths aligned with `electron.vite.config.ts`.
- Electron preload exposes a typed `window.livefx` API with context isolation enabled and Node integration disabled.
- The main process owns the application lifecycle, IPC handlers, local authenticated shutdown endpoint, and window creation.
- `src/shared/contracts.ts` defines domain event and API contracts.
- `src/shared/event-bus.ts` provides in-process event distribution.
- `src/core/effects/effect.ts` and `effect-registry.ts` define the effect abstraction and current effect metadata.
- `src/modules/tiktok/tiktok-connector.ts` defines the adapter boundary.
- `src/modules/tiktok/live-tiktok-connector.ts` implements `TikTokConnector` using `tiktok-live-connector` (adapted from the `trivia en vivo` project), connecting only when the user clicks **Connect** with a `@username`, aggregating likes, and emitting `viewer.joined` (with `avatarUrl`), `comment.received` (feeding TTS), `gift.received`, and `system.message`. `src/modules/tiktok/mock-tiktok-connector.ts` remains available for offline simulation.
- When `viewer.joined` arrives during an active camera session, `HeadViewerOverlay` in `src/renderer/components/head-viewer-overlay.tsx` pins the joining viewer's profile picture (with initial-letter fallback) and username above the streamer's head for 3.5 seconds using `headTop` from `demon-face-tracker.ts`.
- The current scaffold can simulate sample events and trigger effect metadata. The Output window is a fixed-ratio 9:16 portrait preview for TikTok LIVE Studio and supports selectable macOS camera inputs (including Apple Continuity Camera when macOS exposes the iPhone), native camera acquisition followed by full-bleed render-time cover framing, adjustable 50–150% software zoom, two-hand heart detection, avatar image rendering when avatar URLs are supplied, and an on-demand face-tracked demon transformation. The demon transformation uses local person segmentation to replace the camera background with a bundled cinematic inferno and procedural animation. Comment TTS is implemented through a bounded Output-window speech service and the operating system's available Web Speech voices; it consumes `comment.received` domain events.
- The v0.22.1 detection system is organized around three independent methods: **Voice** (microphone acoustic patterns), **Facial** (camera blendshapes), and **Gesture** (camera hand poses). `src/shared/detection-config.ts` is the declarative source of truth for method, category, trigger, thresholds, cooldown, duration, and effect/action. The catalog has **6 effect rules plus 1 stop-only action**: Voice has Super Saiyan (sustained yell), Evil Transformation (strict rhythmic laugh), and Applause (clap); Facial has Happy (bilateral smile + raised cheeks) and Sad (bilateral frown + raised inner brows + supporting tension); Gesture has Thumbs Up and a Victory Sign stop action. Winner and Smart spoken-phrase effects have been removed.
- The native macOS microphone helper uses AVFoundation only. It sends RMS, peak, and zero-crossing-rate features to the main process; raw microphone samples never leave the helper, and no speech transcription or Speech Recognition permission is used. Evil Transformation requires six high-energy, duration-bounded, rhythm-consistent voiced bursts with strict timing/energy/zero-crossing thresholds; ordinary-volume speech, fewer bursts, and irregular vocal bursts are explicitly tested as negatives. Happy renders an enlarged face-anchored grin; Sad renders oversized animated crying eyes with a short synthesized melancholic music bed. Facial rules require configured confidence and stable-expression windows. Camera face/hand tracking runs in the Output renderer using MediaPipe and remains independently enabled through the Control Panel. First use of camera models requires an internet connection to download pinned runtime/WASM and model files; inference runs locally afterward. The TikTok adapter remains simulated, so real LIVE comments are not available until a real connector is integrated. Live microphone pitch-shifting/deeper-voice output is not implemented.

Always inspect the current source before relying on this section; update this section when implementation changes.

## Architecture and code organization

- `src/main/`: Electron main process. Owns windows, app lifecycle, IPC, and OS-level integrations.
- `src/preload/`: narrow, typed bridge from renderer to main process. Expose only required operations; never expose raw Node or Electron APIs.
- `src/renderer/`: React UI and presentation. Keep business rules and integration code out of components.
- `src/shared/`: contracts and reusable cross-process types.
- `src/core/`: application-independent domain abstractions and registries.
- `src/modules/`: replaceable integrations/adapters such as TikTok, audio, camera, tracking, and speech services as they are introduced.

Apply Clean Architecture and SOLID pragmatically:
- Keep domain logic independent of Electron and React.
- Depend on interfaces at integration boundaries; inject implementations from the composition root (currently the Electron main process).
- Prefer composition and dependency injection over unnecessary inheritance.
- Keep UI components focused on presentation and user interaction.
- Keep files small and cohesive. Avoid giant components, duplicated logic, hidden global state, and hardcoded integration behavior in the UI.
- Keep IPC channel names and payloads typed and centralized where practical.
- Validate data crossing IPC boundaries.
- Do not add a framework or abstraction without a concrete need.

## Lifecycle and resource management

- Distinguish **Stop LiveFX** (stop the active session while keeping the Control Panel available) from **Quit application** (gracefully close the app and its windows).
- Full shutdown must be idempotent and should clean up resources in a deliberate order:
  1. Stop accepting new external events and disconnect active integrations.
  2. Stop microphone recognition and TTS/audio playback when those services exist.
  3. Stop camera capture and tracking when those services exist.
  4. Close local servers and IPC/background workers owned by LiveFX.
  5. Close windows and quit Electron.
- Each future service that owns a resource must expose an explicit async cleanup/dispose operation and be registered with the central lifecycle.
- Never kill unrelated Node processes. The `stop` command must target only this LiveFX instance and authenticate its local shutdown request.
- Make startup and shutdown safe to repeat. Handle partial startup failures without leaving orphan processes or ports behind.

## TikTok integration rules

- Keep all TikTok library/protocol-specific code behind `TikTokConnector`.
- Reuse the working connector from the separate TikTok trivia project when its source is supplied; inspect it first and adapt it behind this interface.
- Do not put TikTok connection code in React components.
- Do not connect automatically on app launch or session start.
- The event monitor should present human-readable summaries (viewer joined, comment, aggregated likes, gift, system event), not raw JSON.
- Aggregate likes to avoid flooding the UI with individual events.
- `comment.received` events feed the shared comment TTS service. TTS must not depend on a particular TikTok library or be implemented inside a connector or React event-log component.
- Keep connection state and errors visible in the Control Panel.
- Until a real adapter is integrated and tested, label the current implementation as simulated/mock.

## TikTok LIVE Studio on macOS — mandatory production integration contract

TikTok LIVE Studio on the user's Mac is the sole intended broadcast application. OBS is not a product dependency and must not appear in active setup instructions, architecture decisions, UI labels, audio-routing requirements, or implementation plans. Historical release notes may mention OBS only when explicitly marked historical/superseded.

### Video path: LiveFX Camera

- Canonical pipeline: selected camera (including iPhone Continuity Camera) → camera normalization/orientation → 9:16 compositor (camera, face/hand overlays, backgrounds, viewer graphics, effect layers) → timestamped frame transport → macOS virtual camera extension → TikTok LIVE Studio.
- Publish the virtual device under the stable user-facing name **LiveFX Camera**. TikTok LIVE Studio must see it as a normal macOS camera source.
- Implement the device using Apple's modern **Core Media I/O Camera Extension** architecture, packaged as a camera extension inside the signed LiveFX host app. Apple recommends Core Media I/O extensions over legacy DAL camera plug-ins; macOS 12.3 and later use the system-extension architecture.
- Provision the host app with required System Extension and App Groups capabilities/entitlements. Use an App Group or another documented, permission-safe IPC transport for the extension to receive frames from the host. Do not use screen/window capture as the production video path.
- Do not ship a legacy DAL plug-in, kernel extension, unsigned driver, or instructions to disable SIP. Do not claim that the virtual camera is installed until macOS has approved/activated the extension and TikTok LIVE Studio can enumerate and preview it.
- Publish the exact composed 9:16 frames; preserve aspect ratio, orientation, color format, timestamps, and stable frame pacing. The Effects Output window is only a local preview and must display the same compositor result; it is not the camera device itself.
- Provide explicit install/update/uninstall and permission-status UX for the extension. Handle extension approval, activation failure, app restart, sleep/wake, and device removal without crashing LiveFX.

### Audio path: LiveFX Audio

- Publish a virtual input device named **LiveFX Audio** for selection as TikTok LIVE Studio's microphone/audio source.
- Mix the selected physical microphone, effect sound cues, effect music beds, comment TTS, and optional live voice processing into a single broadcast mix. Expose independent gain/mute controls and a master output meter.
- Fork the raw physical microphone signal before effects/TTS are mixed and send only the required local acoustic features to the Voice detector. Never feed the mixed LiveFX Audio output back into the acoustic detector.
- Provide a separate local monitor path. Avoid creating a feedback loop by monitoring LiveFX Audio into the same physical microphone. Recommend headphones; do not claim guaranteed echo cancellation unless implemented and measured.
- Keep latency bounded and align sample rates/channel layouts. Handle device changes, exclusive access, sample-rate changes, mute states, and Stop/Quit cleanup.
- Evaluate Apple's documented Core Audio Audio Server Driver Plug-in / supported driver-extension approach for the virtual audio device. Package a signed, user-approved installer/uninstaller; do not require disabling SIP or installing untrusted third-party drivers. Do not call a normal app playback stream a virtual input device.

### TikTok LIVE Studio workflow

1. User launches LiveFX and explicitly starts its session.
2. User grants camera/microphone permissions and approves the LiveFX system extensions when macOS requests it.
3. User opens TikTok LIVE Studio, selects **LiveFX Camera** as the video source and **LiveFX Audio** as the microphone/audio source, and verifies both previews/meters.
4. User starts the actual broadcast from TikTok LIVE Studio. LiveFX does not automate the Go LIVE button or handle TikTok account credentials.
5. LiveFX detections, effects, music, and TTS continue independently while TikTok LIVE Studio handles broadcasting.

TikTok's desktop LIVE documentation describes selecting video and audio sources from the computer. Treat this as evidence of the desktop source-selection workflow, not a guarantee that a custom LiveFX extension is compatible: validate enumeration and video/audio preview in the user's installed macOS TikTok LIVE Studio build.

### Integration boundaries and tests

- Keep TikTok event ingestion (`TikTokConnector`) separate from AV device publishing. Camera/audio virtual devices must function even while the TikTok event connector is disconnected.
- The current `MockTikTokConnector` remains a simulator. Do not claim real comments, viewer joins, likes, or gifts until a real connector is integrated and tested.
- Add device-level tests for install/activation state, source enumeration, frame continuity, portrait dimensions, audio mix routing, microphone-detector isolation, latency, recovery, and graceful uninstall.
- A successful renderer preview is not proof that TikTok LIVE Studio can see the virtual devices. A successful local unit test is not proof of real-time audio/video performance. The final acceptance test must select both devices inside TikTok LIVE Studio and verify its preview meters/video before a practice/private test broadcast.

Apple technical references: [Core Media I/O](https://developer.apple.com/documentation/coremediaio), [Creating a camera extension with Core Media I/O](https://developer.apple.com/documentation/coremediaio/creating-a-camera-extension-with-core-media-i-o), [Core Audio](https://developer.apple.com/documentation/CoreAudio), and [Creating an Audio Server Driver Plug-in](https://developer.apple.com/documentation/CoreAudio/creating-an-audio-server-driver-plug-in). TikTok reference: [LIVE Manager desktop video/audio source workflow](https://seller-us.tiktok.com/university/essay?knowledge_id=1195537245292331).

## Detection-system architecture contract (current in v0.22.1)

- Keep the three detection methods independent: `voice` (microphone), `facial` (camera), and `gesture` (camera). Each has its own Control Panel enable/disable state. Do not let a facial/gesture model failure disable microphone detection, or vice versa.
- Add and edit detection rules in `src/shared/detection-config.ts`; do not duplicate rule IDs or matching configuration in UI components or tracker services. Each rule defines its method, category, name/description, trigger shape, effect or action, finite/indefinite duration, cooldown, and minimum confidence.
- The categories are: Voice → `plays-indefinitely` / `plays-for-a-few-seconds`; Facial → `plays-for-a-few-seconds`; Gesture → `start-effects` / `stop-effects`. A `null` duration means indefinite; finite temporary effects use a configurable duration around 2–3 seconds.
- `DetectionRegistry` validates configuration at startup. `DetectionService` is the only policy gate for confidence, per-rule cooldown, source-event deduplication, effect duration, and configured actions. Trackers/classifiers report detections; they do not directly create or stop effects.
- Happy and Sad blendshape thresholds live in each facial rule’s `trigger.facialTuning` object in `src/shared/detection-config.ts`. The face classifier must read those values rather than re-declaring numeric thresholds. Both reactions require bilateral mouth features; qualifying combinations must produce confidence at least equal to the rule’s `minimumConfidence`. Keep thresholds validated in the registry.
- The Victory Sign is a stop-only gesture. Its configured action dynamically stops active effects registered under Voice → `plays-indefinitely`; it must not trigger a new effect. New indefinite voice effects must therefore be added to the detection config, and they will be included without changing stop-gesture code.
- Continuous detections must trigger on state transitions, not every frame. Classifiers own stable/active/rearm state; `DetectionService` adds a second cooldown and source-event deduplication guard.
- Every triggered visual effect must have a non-silent `EffectAudioCue` implemented in `EffectAudioEngine`. The Victory Sign stop action is not a visual effect and does not require a cue. The hand-heart's separate sound remains required.
- Keep classifiers independently testable: acoustic pattern detector, blendshape expression classifier, and hand gesture classifier must accept feature data and return typed detections without depending on React or Electron.
- Adding a detection rule should normally require a config entry, any new classifier-specific pattern/feature, an effect registry entry with visual/audio treatments when it creates a new effect, and tests. Do not change the IPC protocol, Control Panel layout, or central detection architecture just to add another rule.

## Audio, voice, camera, and effects rules for future work

- Keep separate input/output paths:
  - TikTok comments feed the TTS queue.
  - The native macOS microphone helper captures audio for acoustic-pattern detection only. It does not transcribe speech.
  - Effect sounds/music use a separate effects audio service.
- Do not route TTS output digitally into voice recognition. The microphone can still acoustically pick up speakers in the room; use a headset or speaker separation where necessary, and never claim guaranteed echo rejection unless the active recognition engine provides and verifies it.
- Voice detection runs only when the user explicitly enables the microphone during a running session. The native Swift helper owns `AVAudioEngine` capture and emits only acoustic features for clap/yell/evil-laugh classification. Do not add spoken-phrase recognition or cloud speech services unless Frank explicitly changes the specification. No raw samples, waveforms, or transcripts may be sent to Electron, stored, or logged.
- Keep comment TTS in the separate Effects Output renderer and never route TTS text/audio digitally into the command recognizer. The microphone can still acoustically pick up speakers; recommend a headset and never claim guaranteed echo rejection. Do not store or log microphone audio or arbitrary transcripts.
- There is no active spoken-phrase matcher in v0.22. The Winner and Smart rules, phrase router, and Speech framework dependency were removed. Audio patterns are classified from the small feature payloads emitted by the microphone helper and passed through `DetectionService`. Per-rule thresholds and cooldowns are declared in `detection-config.ts`. Manual effect buttons remain available. Stop and release the helper on Stop LiveFX, Control Panel close, errors, and application shutdown.
- Bound queues and visual lifetimes so comments, avatars, likes, or effects cannot accumulate indefinitely. TTS comment queue is capped at six pending items, strips URLs/control characters, truncates spoken comments to 240 characters, and deduplicates identical username/comment pairs for 12 seconds.
- TTS must expose enable/disable, an available system voice selector, speaking rate, volume, and a test-voice action in the Control Panel. Keep a clear status message and cancel pending/current speech on Stop LiveFX or renderer disposal.
- Make effects modular and register them through an abstraction/registry. Do not hardcode effect behavior into UI components.
- **Sound is mandatory for every effect and gesture-triggered effect experience.** Every `EffectDefinition` must specify a real `EffectAudioCue`; the audio engine must implement that cue. Do not use a silent/no-op cue. A dramatic pause may use a quiet suspense tone, but it must still produce sound. Hand-heart detection also produces a short sound cue, with transition detection and cooldown so it does not play every inference frame.
- Keep rendering/output concerns separate from effect logic and TikTok LIVE Studio device publishing.
- Release webcam, microphone, audio, tracking, and other hardware resources on stop/quit.

## Dependencies, scripts, and environment

- Read `package.json` before changing dependency versions or scripts.
- Use the project scripts where possible:
  - `npm run dev` — Electron/Vite development mode.
  - `npm run build` — production build.
  - `npm run preview` — preview the built app.
  - `npm run typecheck` — TypeScript type check.
  - `bash start` — user-facing macOS startup command.
  - `bash stop` — user-facing graceful shutdown command.
- Node.js 20+ is the documented requirement.
- Do not use `npm audit fix --force` or upgrade major dependencies blindly. Review audit findings and compatibility before changing versions.
- Electron's native application binary must be present, not merely its npm wrapper package. npm may skip install scripts; the launcher must invoke Electron's official post-install through `npm_config_ignore_scripts=false npm rebuild electron --foreground-scripts`, resolve the actual executable with `require('electron')`, verify that executable exists and runs, and show diagnostic output on failure. Do not silently swallow installer errors.
- Do not run broad process-kill commands such as `pkill node`; they may terminate unrelated user processes.

## Working process for coding agents

1. Read this file and the relevant source files before editing.
2. Identify the user-visible behavior and the smallest responsible module to change.
3. Preserve existing behavior and the requirements above unless Frank explicitly changes them.
4. Implement the change in the appropriate layer; avoid unrelated refactors.
5. Run `npm run typecheck` and `npm run build` when dependencies and the environment allow. Run relevant tests if present.
6. Inspect the final diff and check that startup/shutdown instructions still work.
7. Report exactly what changed, what was tested, and what remains unverified. Never describe a test as passed if it was not run.

## Keeping this document current

After every significant, verified architectural or behavioral change:
- Update this `AGENTS.md` in the same change set.
- Update the README when user-facing setup, operation, requirements, or limitations change.
- Record important decisions, constraints, known bugs, and pending work.
- Keep the document concise and factual. Do not add minor cosmetic changes or claim unverified work as completed.
- If source code and this document disagree, the source code is authoritative; inspect it and correct this document.

## Known limitations and next work

- Real TikTok event integration is not implemented; the current connector is a mock. The macOS LiveFX Camera and LiveFX Audio virtual devices are also not implemented yet. These are the next production-integration milestones required for the TikTok LIVE Studio workflow.
- The v0.22.1 detection architecture, rule validation, core policy, synthetic acoustic tests, face-blendshape tests, and hand-gesture tests are implemented in source. Acoustic thresholds (especially claps, yells, and the stricter six-pulse evil laugh), facial expression confidence, and hand-gesture recognition still need calibration on Frank's real microphone/camera and lighting. The macOS Swift helper must be compiled and exercised on the target Mac; Linux can only parse-check the Swift source, not link Apple's AVFoundation framework.
- Winner and Smart spoken-phrase triggers have been removed. Microphone detection is acoustic-only; no Speech Recognition permission or cloud fallback is part of the current design.
- MediaPipe runtime/model downloads are required on first use; model inference runs locally after download. The user must grant camera access and independently enable Facial or Gesture detection.
- Live microphone pitch-shifting/deeper-voice output, real TikTok event integration, the Core Media I/O LiveFX Camera extension, and the Core Audio LiveFX Audio virtual input remain future work. Comment TTS consumes normalized `comment.received` events but cannot read real LIVE comments until a real connector is integrated.
- Add tests for lifecycle, connector behavior, event aggregation, and effect registration as those modules are implemented. Run `npm run test:detection-system` for the current acoustic/facial/gesture suites.
- Validate a full macOS startup, microphone permission, real-time acoustic pattern quality, facial overlays/music, and shutdown on Frank's Mac.


## v0.7 startup repair

The launcher now uses `npm rebuild electron --foreground-scripts` with install scripts explicitly enabled instead of invoking `node_modules/electron/install.js` directly. It resolves Electron's actual executable, checks its file type, runs `--version`, and prints package/dist diagnostics if the binary is missing. This addresses the v0.6 case where the direct installer returned without leaving a runnable binary. A full download and launch still must be confirmed on the user's Mac.


## v0.8 Electron binary download safeguard

Before running Electron's post-install, the launcher clears `ELECTRON_SKIP_BINARY_DOWNLOAD` and its npm-config variants because these flags intentionally suppress the binary download. It verifies the resolved executable, retries with Electron's official `install.js` if npm reports success but no binary exists, and prints `path.txt` plus package/dist directory diagnostics if installation still fails. A full macOS download and launch must be confirmed on the user's machine.


## v0.9 Node 26 Electron extraction compatibility

Electron 34.5.8 depends on `extract-zip@^2.0.1`, which resolves to a `yauzl@2.x` implementation that can silently stop extracting large Electron ZIP entries on Node 24.16+ and Node 26. This leaves only `LICENSES.chromium.html` in `node_modules/electron/dist/` and no `path.txt`, despite the installer exiting with status 0. The project pins `extract-zip`'s `yauzl` dependency to `3.3.1` via npm `overrides`. The launcher verifies the resolved nested version before running Electron's installer. Do not remove this override while the project uses an affected Electron/extract-zip combination.


## v0.10 manual applause and webcam preview

- Manual effect buttons call the main-process effect registry and broadcast `effect.triggered` to both renderer windows. The applause button additionally generates a short local Web Audio clap pattern from the click gesture; the Output window displays a timed applause/confetti animation. Other effects retain their existing basic visual treatment and are not yet fully implemented.
- The Output renderer checks session state and requests webcam video when the LiveFX session starts. It mirrors the feed for a typical front-facing webcam, displays permission/device errors, offers a retry action, and stops media tracks when the session stops or the window closes. No microphone audio is requested.
- Electron's default session allows `media` and `camera` permission requests; the renderer does not request microphone access. macOS privacy consent is still controlled by macOS; camera availability and permission behavior must be verified on the user's Mac.
- A real macOS camera permission prompt, live camera preview, and audible applause have not been verified on hardware in the development environment.


## v0.10.1 reliable manual applause trigger

- The applause sound now uses one reusable Web Audio context. `AudioContext.resume()` is invoked synchronously from the user's click handler, before awaiting the main-process IPC call, avoiding loss of browser user activation across an asynchronous boundary. The context is closed when the Control Panel renderer is disposed.
- Each effect event carries a monotonically unique `triggerId`. The Output renderer keys the visual effect by that ID so repeated triggers of the same effect restart the animation rather than leaving an unchanged React state/CSS animation. The effect timeout only clears the matching trigger.
- Rapid applause clicks are allowed to overlap; each click schedules its own short clap pattern on the shared audio context.
- Audible playback and repeated-trigger behavior still require confirmation on the user's Mac.


## v0.11 modular effects engine

- `EffectRegistry` is the single source of truth for effect metadata: enabled state, trigger phrase, duration, visual theme, audio cue, and overlay title. Keep this metadata typed in `src/shared/contracts.ts`.
- `EffectService` validates effect IDs, creates unique trigger IDs, and publishes `effect.triggered` domain events through `EventBus`. IPC handlers should delegate to this service rather than implementing effect behavior.
- The Control Panel's `EffectAudioEngine` owns synthesized Web Audio cues. Unlock/resume its AudioContext directly from Start LiveFX or an effect-button user gesture; play cues in response to `effect.triggered` events so future event sources share the same audio path. Dispose its AudioContext on renderer teardown.
- The Output window's `EffectOverlay` owns effect visuals. It receives the registry definition and unique trigger ID; it must not know about IPC or TikTok. Effect lifetime comes from `durationMs`, not a hardcoded global timeout.
- Adding a new effect should require a typed ID, one registry definition, a mandatory non-silent audio cue implementation, and a visual treatment. The v0.13 sound contract supersedes the original v0.11 allowance for silent effects. Do not duplicate event transport or add effect-specific IPC channels.
- Sounds are currently synthesized tones/noise, not licensed music or production sound recordings. Real music assets and custom effect editing remain future work.


## v0.12 hand gesture tracking

- `src/renderer/services/hand-gesture-tracker.ts` owns MediaPipe initialization, VIDEO-mode two-hand landmark inference, heart-pose detection, smoothing, and disposal. Do not put landmark inference or gesture heuristics in React components.
- The heart pose currently requires both index fingertips to meet above both joined thumb tips. The visual is anchored between the two fingertip-pair midpoints in mirrored camera coordinates. Keep the detection tolerant but conservative enough to avoid false positives.
- Tracking starts only after the webcam video is playing, is throttled to approximately 15 inference frames per second, and must be disposed on session stop, camera replacement, and renderer teardown. Tracking errors must not mark the camera itself as failed.
- The pinned MediaPipe Tasks Vision module/WASM and official hand-landmarker model are fetched from jsDelivr and Google Cloud Storage at runtime. First-time hand tracking therefore needs internet access. Camera frames are processed locally; do not upload frames or add remote video processing. If offline operation becomes a requirement, vendor the pinned WASM and model assets in a separately reviewed change.
- Viewer join UI uses `avatarUrl` when present and falls back to the user's initial. Keep avatar display bounded to three entries and expire entries after six seconds.
- Remaining explicitly requested features: live microphone pitch-shifting/deeper-voice output, full party background/music, production sound assets, and a real TikTok connector. The current TikTok connector remains mock-only. Comment TTS and opt-in AVFoundation microphone acoustic-pattern detection are implemented in source; clap/yell/laugh thresholds still need calibration with the actual Mac microphone and room. Spoken-phrase recognition was removed in v0.22.0. Do not claim real TikTok integration or live voice transformation until source and hardware tests confirm them.
- Always update this file in the same change set after every significant verified architecture or behavior change, and update README for user-facing behavior/requirements.


## v0.13 adjustable camera, sound contract, and demon transformation

- The main process owned camera zoom state (default `0.80`, bounded from `0.60` to `1.00` at the v0.13 release) and exposes typed `getCameraZoom`, `setCameraZoom`, and `onCameraZoomChanged` APIs through preload. The Control Panel slider updates the Output window without coupling the two renderer components. The Output camera uses a sharp contained foreground layer over a blurred cover-fill layer so zooming out does not leave empty black bars in the portrait output.
- Face tracking is isolated in `src/renderer/services/demon-face-tracker.ts`. It lazily loads the pinned MediaPipe Tasks Vision Face Landmarker only when the demon effect is active, detects one face locally, smooths eye/horn anchors, and exposes normalized geometry. Dispose it when the effect ends, the camera stops, or the Output renderer closes.
- `DemonFaceOverlay` owns face-attached red eye and horn presentation; `EffectOverlay` owns the independent atmospheric hellfire layer. The new `demon-transformation` definition is registered through `EffectRegistry`, uses the common `effect.triggered` event path, and declares its own `demon` sound cue. Face landmarks are mapped through the same camera-fit/zoom transform as the mirrored video.
- Every registered effect must declare a non-silent `EffectAudioCue`, and the audio engine must implement that cue. The former silent `dramatic-silence` entry now uses a quiet suspense cue. The hand-heart gesture publishes a cooldown-limited `gesture.heart.detected` event and plays a short `heart` cue in the Control Panel audio engine; it does not emit an audio event every tracking frame. New effects must add their audio cue in the same change as their registry and visual implementation.
- The demon effect includes a locally synthesized low growl/sting. This is not yet a live microphone pitch-shifter; live deep-voice processing must be implemented later in a separate microphone/audio-routing module with feedback protection and integration into the LiveFX Audio virtual input.
- The face model and MediaPipe runtime are fetched from the pinned jsDelivr package and Google model hosting on first demon activation. Internet access is needed for first-time setup; frames are processed locally and not uploaded. Face tracking stops after the effect duration and releases the landmarker.


## v0.14 animated inferno background replacement

- Added `src/renderer/services/hell-scene-renderer.ts` as the isolated service for the demon scene's person segmentation, camera compositing, and background animation. The bundled cinematic base artwork is `src/renderer/assets/demon-hellscape.png`; Vite resolves it through the static `new URL(..., import.meta.url)` reference. Do not put segmentation inference, canvas drawing, ember simulation, lava, smoke, or flame rendering in the React Output component.
- The renderer lazily loads the pinned MediaPipe Tasks Vision runtime and Google's `selfie_segmenter` model only while the demon effect is active. It uses the VIDEO-mode `ImageSegmenter` confidence mask to isolate the person, composites the live camera subject over a locally drawn hell scene, and mirrors/scales the cutout to match the camera zoom and face-overlay coordinate system.
- The hell scene uses bundled high-detail 9:16 inferno artwork as its base, then animates slow atmospheric camera drift, drifting smoke, a pulsing portal glow, edge flames, lava filaments, and rising embers. It is rendered to a dedicated canvas at up to 30 frames per second; segmentation is throttled to approximately 10–11 frames per second to limit CPU use.
- Keep the original camera video visible until the first valid person mask has been produced. If model loading or segmentation fails, restore the original camera layers, show a clear fallback status, and keep face tracking/effect controls independent. Never leave the Output window black because a background model failed.
- Keep the canvas and segmenter scoped to the active demon effect. Cancel the animation frame, close the ImageSegmenter, clear canvas resources, and stop inference when the effect expires, the camera stops, another effect replaces the demon effect, or the Output renderer unmounts.
- Camera frames and segmentation masks are processed locally in the Output renderer and are not uploaded. The first activation requires internet access to load the pinned MediaPipe runtime/WASM and the Google-hosted selfie segmentation model. Do not download or cache camera frames remotely.
- The demon transformation continues to use the registry's mandatory `demon` audio cue. The background renderer does not create a separate effect definition or bypass the shared EffectService/EventBus/IPC trigger path. Every new registered effect must continue to include a non-silent implemented sound cue, and update this file in the same change set.
- Verify the effect on the user's Mac with different lighting, backgrounds, hair/clothing, camera framing values, repeated activations, and cancellation while the segmentation model is loading. TypeScript syntax and local static checks do not replace hardware verification.


## v0.15 selectable macOS cameras and Continuity Camera

- Camera acquisition and device discovery are isolated in `src/renderer/services/camera-device-service.ts`. Keep `getUserMedia`, camera device enumeration, and device-change subscriptions there; do not duplicate browser media APIs inside UI components.
- Apple Continuity Camera is not a separate LiveFX streaming protocol. When enabled and available, macOS exposes the iPhone as an ordinary Chromium `videoinput`. Discover inputs with `navigator.mediaDevices.enumerateDevices()` only after camera permission/stream startup so labels are available. Treat an iPhone/Continuity label as metadata for display only; do not assume a specific device name or platform API.
- The Control Panel camera selector receives device metadata from the Output renderer through the typed preload API and main process. Device IDs are opaque and must only be used as `deviceId: { exact: selectedId }` constraints. Keep the selected ID in the main process and broadcast changes to the Output renderer; never expose raw Electron/Node APIs to either renderer.
- When a specific device is selected, do not also force `facingMode: "user"`; Continuity Camera uses the iPhone's rear camera and the exact device constraint takes precedence. The system-default option may use the normal front-facing preference. Audio must remain disabled for camera acquisition (`audio: false`) until a separate, explicit microphone/audio-source design is approved.
- Changing camera input must stop the old MediaStream and dispose hand tracking, face tracking, and the inferno renderer before acquiring the new stream. Restart those services against the new video element. Do not silently fall back from an explicitly selected camera if it disconnects; report the loss and let the user choose another input. Device-list refreshes must be handled for macOS `devicechange` events and the Control Panel refresh action.
- Preserve the system-default camera choice and graceful handling of an unavailable/disconnected device. Camera selection is currently held in main-process memory for the app lifetime; persistent preference storage is not part of v0.15.
- Continuity Camera requirements are maintained in README. Link to Apple's current support page rather than hardcoding requirements in multiple UI locations. Test on supported hardware because simulator/static tests cannot confirm that an iPhone is exposed by macOS.
- v0.15 adds no new visual effect, so it does not add a new sound cue. The mandatory sound contract for every registered effect remains unchanged.


## v0.16 portrait Continuity Camera and expanded zoom (historical behavior)

- The original v0.16 release called `openCameraStream(deviceId, true)` for the iPhone and requested ideal portrait dimensions plus `resizeMode: crop-and-scale`. This approach is superseded by v0.18 below because the source-level crop can make the iPhone feed look unnaturally zoomed in. Do not copy this capture constraint into current camera code.
- LiveFX Output itself is a 9:16 window. Keep the sharp camera video `object-fit: contain` and centered so the full portrait image is shown without stretching or unexpected cropping. The separate blurred background layer may use `object-fit: cover` to fill minor aspect-ratio differences. Do not force a CSS rotation when the stream is already portrait. Output reports whether macOS actually returned a portrait or landscape track; if an iPhone still reports landscape, inspect the selected input, Continuity Camera orientation, and negotiated track settings before adding any rotation workaround.
- Camera zoom is a shared main-process setting, default `1.00`, bounded `0.50`–`1.50`. Apply the same scale consistently to the visible camera, heart-gesture anchor, face-tracking overlays, and demon person composite. Keep the geometry helpers and demon renderer bounds in sync with this range. A 100% value means native negotiated framing; below 100% zooms out and above 100% zooms in.
- The Continuity Camera uses the iPhone rear camera and is displayed unmirrored to match the natural phone-camera view. The Mac built-in/front webcam remains mirrored. Pass the same `mirrorOutput` policy to the hand tracker, face tracker, and demon person compositor; do not fix mirroring only in CSS or the hand/face overlays will be displaced or reversed.
- When switching sources, recompute the camera source type and actual track orientation after the new stream is playing. Stop/release the previous stream and tracking services before opening the replacement. Do not assume every external camera is an iPhone merely because a nonempty device ID is selected; use the enumerated `CameraDeviceInfo.source` classification.
- v0.16 implementation notes: camera device metadata is looked up in the published list (with a local re-enumeration fallback); iPhone Continuity Camera gets portrait-friendly constraints; `cameraFrameOrientation` is populated from `MediaStreamTrack.getSettings()` or the video dimensions; Control Panel zoom range is 50–150%; `AGENTS.md` and README are required update targets for future camera framing work.


## v0.18 native Continuity Camera wide-angle framing

- Apple documents Continuity Camera as exposing the iPhone's rear-facing wide-angle camera to macOS apps. Through the current Chromium `getUserMedia` / `enumerateDevices` integration, treat the iPhone as one logical video input. Do not claim that LiveFX can choose the iPhone's macro, ultra-wide, main-wide, or telephoto physical lens individually; the API does not expose a per-lens selector for this source.
- The v0.16 forced portrait constraints (`aspectRatio: 9/16` plus `resizeMode: crop-and-scale`) can create a very tight center crop from the native Continuity Camera feed. Do not restore that constraint for iPhone cameras. Request only an ideal frame rate and let macOS/Continuity Camera negotiate its native resolution, orientation, and aspect ratio. Keep `audio: false`.
- When `MediaStreamTrack.getCapabilities()` exposes a `zoom` range containing 1.0, `camera-device-service.ts` may request `advanced: [{ zoom: 1 }]` as a best-effort native 1× setting. If the capability is absent or the request is rejected, continue with the native Continuity Camera wide-angle feed. Never fail camera startup just because hardware zoom control is unavailable. Keep the app's 50–150% zoom slider separate as a software framing operation.
- Treat the negotiated track's actual width/height as authoritative. Preserve the complete native Continuity Camera frame in the sharp Output foreground with contain-fit; use the separate blurred background layer to fill the 9:16 canvas. Heart placement, face overlays, and the demon person composite must use the same contain-fit geometry. Never force a center crop on the iPhone source or use cover-fit for its sharp foreground; that can recreate the tight framing this change is intended to fix.
- Keep the iPhone feed unmirrored and the Mac front camera mirrored. The camera status should identify the iPhone wide-camera source and actual orientation, without falsely claiming that a separate macro lens was selected or disabled.
- Update `camera-device-service.ts`, Output CSS, overlay coordinate helpers, demon renderer framing, README, and this file together whenever Continuity Camera framing changes. A successful static/type check does not replace testing with the user's specific iPhone and Mac; record whether the track exposes `zoom`, its actual settings, and negotiated dimensions during hardware verification.


## v0.19 portrait composition contract (rendering rules retained; OBS delivery superseded)

- The Effects Output preview and canonical camera-compositor frame are true 9:16 portrait canvases, 540×960 logical pixels by default. The macOS preview BrowserWindow may retain 9:16 while resizing (`setAspectRatio(9 / 16)`); the virtual camera extension must publish 9:16 frames independently of the preview window size. Do not allow a landscape broadcast frame.
- The regular camera scene is full-bleed inside that 9:16 viewport. The foreground camera must use `object-fit: cover` and `object-position: 50% 50%`: preserve source proportions, never stretch, and do not render a blurred duplicate-camera background or letterboxed landscape image. Do not show app/debug labels, tracking status, camera status, or inferno status badges in the final scene that is published through LiveFX Camera; diagnostics belong in the Control Panel/logs. Intentional viewer graphics, hand-heart, and active effect overlays remain allowed.
- Continue requesting the Continuity Camera's native stream dimensions. Do not request `resizeMode: crop-and-scale` or force 9:16 constraints at camera acquisition. Apply exactly one predictable render-time `cover` crop to fit the vertical canvas. This is the intended TikTok-style portrait composition; if the native source itself is landscape, side portions must be cropped to make a true 9:16 video. This is a geometric constraint, not a camera-lens selection.
- The software zoom value (0.50–1.50) applies after the cover fit. 100% is the crop-to-fill baseline; above 100% zooms in. Below 100% can expose the black stage because software cannot widen the physical camera's field of view. Do not restore blurred side-fill to conceal this trade-off. Do not claim a software zoom-out is equivalent to the iPhone ultra-wide lens.
- All geometry consumers must use the exact same `cover` scale formula: `Math.max(containerWidth / sourceWidth, containerHeight / sourceHeight) * zoom`. This includes heart gesture anchors, demon face landmarks, and the person composite in the inferno renderer. Keep centering, camera mirror policy (iPhone unmirrored, Mac front camera mirrored), and zoom identical across all layers.
- The inferno's background remains full-frame 9:16, and its person cutout must be drawn with the same cover transform as the ordinary camera feed. Do not revert it to `contain`, or the person will become smaller/shifted relative to the camera mode.
- README and this file must be updated in the same change set whenever output ratio, fit strategy, zoom, or LiveFX Camera composition changes. Verify static output dimensions, aspect-ratio enforcement, CSS fit mode, coordinate math, and effect layers. A local build/static check does not replace testing with the user's actual iPhone/Continuity Camera and TikTok LIVE Studio.

### Superseded camera rendering guidance

Older v0.13–v0.18 notes describing a blurred background layer and a `contain`-fit sharp foreground are historical only. They are superseded by the v0.19 full-bleed 9:16 `cover` output contract above. Never reintroduce blurred side-fill for the standard camera scene.


## v0.20 native macOS voice-command contract (historical; removed in v0.22.0)

> **Historical documentation only. Do not implement or restore this phrase-recognition design.** v0.20–v0.21 used Apple's Speech framework for spoken commands. v0.22 removed Winner and Smart, deleted the phrase matcher/router, and replaced the helper with AVFoundation-only acoustic analysis. The current microphone helper does not transcribe speech and does not request Speech Recognition permission.

- The Electron renderer must not use the Web Speech `SpeechRecognition` API. Standard Electron/Chromium builds do not include the proprietary remote speech backend and explicitly stub on-device speech recognition; this path can appear to start but return network errors. Keep speech recognition outside Chromium.
- `native/macos/LiveFXSpeechHelper.swift` is the native input adapter. The startup script `scripts/build-native-speech-helper.sh` compiles it with the Apple Swift compiler into `native/build/LiveFXSpeechHelper.app`; the helper bundle's `Info.plist` must include `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription`. If Swift/Command Line Tools are absent, do not fail the whole LiveFX startup; expose a clear unsupported/setup message and keep manual buttons available.
- The native helper build must resolve the macOS SDK with `xcrun --sdk macosx --show-sdk-path` and pass it explicitly to the compiler using `-sdk "$MACOS_SDK"`. The real compiler returned by `xcrun --find swiftc` may not infer the SDK automatically; omitting `-sdk` can produce `unable to load standard library for target 'arm64-apple-macosx…'` even when Swift and Command Line Tools are installed.
- `scripts/build-native-speech-helper.sh` must return a nonzero status when the compiler or SDK is unavailable or Swift compilation fails. `start` may catch that failure, print the real diagnostic, continue launching LiveFX with voice commands unavailable, and preserve manual effect buttons. Never convert a compilation error into an exit code of zero or tell the user to reinstall Command Line Tools when `swiftc` is already present.
- At the v0.20 baseline, the helper used `AVCaptureDevice`/`AVAudioEngine` for microphone capture and Apple `SFSpeechRecognizer` for recognition. v0.21 keeps `requiresOnDeviceRecognition = true` and checks `supportsOnDeviceRecognition`, but separates speech authorization/model availability from audio-pattern detection. Never fall back to remote/cloud recognition. The selected language may resolve to a supported fallback locale; report the actual locale to the Control Panel.
- The helper communicates with the Electron main process using newline-delimited JSON on stdout. Keep microphone capture, permission handling, and raw audio entirely inside the helper. The main-process `NativeVoiceCommandService` supervises the child process, validates messages, and handles process cleanup; the renderer gets only typed status and recognized-effect events through preload.
- Bind helper stdout/stderr handlers to the specific child-process instance and ignore output unless that child is still the active helper. Rapid stop/start must never let a previous helper update the new session status or deliver stale transcripts.
- Voice commands are off by default and may be enabled only after the user explicitly toggles the feature during a running session. `session:stop`, Control Panel close, helper errors, and application shutdown must stop the helper and clear pending router timers. The Output window must never request microphone permission for camera video, and the Control Panel renderer must not capture microphone media itself.
- `src/shared/voice-commands.ts` owns command definitions and accent/punctuation normalization. `matchVoiceCommand` detects an allow-listed phrase anywhere in the current recognized utterance, using token boundaries so a command does not match inside a larger word. If one utterance contains multiple commands, the earliest match wins; ties at the same start position prefer the longest alias. `VoiceCommandRouter` requires a stable native `utteranceId` plus monotonically increasing `utteranceSequence`, ignores stale callbacks, and consumes each matched utterance at most once. The router requires the same command candidate to remain stable for 280 ms, then invokes the normal `EffectService` so the mandatory effect audio cue still plays. Keep only the 350 ms per-effect duplicate safeguard. Bound the handled-utterance cache (256 entries, two-minute TTL) and clear it when the microphone session stops or the language changes.
- Keep TikTok comment TTS separate from microphone recognition. The microphone can acoustically pick up speaker output; recommend a headset, but do not claim guaranteed echo cancellation. Do not persist or log microphone audio or arbitrary transcripts.
- Historical v0.20–v0.21 note: the old allow-list and Winner/Smart phrase rules were removed in v0.22.0. Current Voice rules are acoustic-only and are configured in `src/shared/detection-config.ts`.
- Update README and this file whenever helper build requirements, supported locales, phrase aliases, privacy guarantees, lifecycle, or recognition behavior changes. Static tests of phrase matching and protocol parsing do not replace a real macOS helper build, permission prompt, local recognition-model, and microphone test.


## v0.20.1 — native speech helper SDK resolution

The v0.20.0 helper build invoked the real `swiftc` executable without an explicit macOS SDK path. On some Command Line Tools installations, this fails with `unable to load standard library for target 'arm64-apple-macosx…'` even though the compiler is installed. The build script now resolves the SDK through `xcrun --sdk macosx --show-sdk-path` and passes `-sdk <path>` to `swiftc`. It reports the selected compiler and SDK, propagates build failures as a nonzero status, and `start` catches that optional-feature failure while continuing to launch LiveFX with voice commands clearly unavailable. A real compile with the user's macOS 16.0 SDK is still required to close hardware verification.


## v0.20.2 — command phrases inside natural sentences

- Voice commands no longer require the entire recognized utterance to equal the command phrase. A listed command such as `aplausos` or `fuego` can appear within a longer sentence such as `por favor, aplausos para todos` or `cuando diga fuego, activa el efecto`.
- Matching remains allow-list-only and uses normalized token boundaries; `fire` does not match inside `firefighter`. Punctuation is treated as a word separator. If multiple commands occur in one utterance, the earliest match wins, with the longest alias preferred when matches start at the same position.
- Historical v0.20.2 behavior: the router used a 450 ms stable-match debounce and partial updates refreshed its pending transcript. This was superseded in v0.20.4 by monotonic utterance sequencing and a single 280 ms stable-command debounce.
- The Control Panel explains that commands can be spoken alone or naturally inside a sentence. This behavior is covered by focused matcher tests; the native macOS microphone recognizer still requires real-device testing for recognition accuracy.


## v0.20.3 — one trigger per spoken utterance

Superseded by v0.20.4: the helper now streams partial transcript updates with a stable ID and monotonically increasing sequence. Do not use a second 450 ms main-process debounce or a 4.5-second per-effect cooldown. The router must reject older sequence numbers, consume each matched utterance at most once, and allow a deliberate repeat in a new utterance after only a 350 ms duplicate safeguard.


## v0.20.4 — voice-command timing, freshness, and repeat behavior

- Use `SFSpeechRecognitionTaskHint.dictation` because the user speaks commands inside normal sentences. Keep `requiresOnDeviceRecognition = true`; do not add an online/cloud fallback.
- Speech helper callbacks are marshalled onto the main queue before changing utterance state. The helper streams every recognized partial update for the current utterance. Group updates after a 750 ms segment gap and keep its ID/sequence stable. Treat first-segment timestamp revisions within 500 ms as the same utterance and discard callbacks that move backwards beyond that tolerance.
- Every new utterance gets a helper-process-wide monotonic `utteranceSequence` plus a stable `utteranceId`. Keep the sequence increasing across Speech task rotations. Include both fields in the JSON-line protocol; validate them in `NativeVoiceCommandService`.
- `VoiceCommandRouter.receiveTranscript` accepts the sequence. Drop callbacks with a sequence lower than the newest one seen; a newer sequence flushes any stable pending command from the previous phrase. Require the same matched command to remain stable for 280 ms, consume a matched utterance ID once, and then trigger through `EffectService`. Do not wait for the complete sentence to finish when the command is already stable.
- Retain only a 350 ms per-effect safeguard after utterance-ID/sequence deduplication. The previous 4.5-second cooldown caused legitimate repeated commands to be dropped and must not be restored without an explicit product decision.
- Historical test note: `npm run test:voice-commands` belonged to the removed phrase-router implementation and no longer exists. The current test command is `npm run test:detection-system`.
- Historical v0.20–v0.21 only: verify the former Speech helper on macOS with real speech and different microphone conditions. The current v0.22.1 helper is AVFoundation-only; test acoustic patterns with the target Mac microphone.


## v0.21.0 — initial Voice, Facial, and Gesture detection system (superseded by v0.22.0)

- Replaced the earlier general-purpose spoken-effect command list with the detection-system specification. The configuration contains **8 effect rules plus 1 stop-only action**: Voice has 2 indefinite and 3 temporary rules; Facial has Sad and Happy temporary rules; Gesture has temporary Thumbs Up and a Victory Sign stop action.
- Added `src/shared/detection-config.ts` as the single declarative catalog. Rules define method, category, description/trigger, effect or action, duration, cooldown, and minimum confidence. `DetectionRegistry` validates the catalog; `DetectionService` applies shared detection policy.
- Voice uses the native macOS microphone helper for three acoustic patterns (sustained AHHH yell, rhythmic evil laugh, sharp clap) and optional on-device spoken phrase recognition for Winner and Smart. Raw microphone samples remain inside the helper; only RMS, peak, and zero-crossing metrics cross into the main process.
- **Important:** microphone acoustic-pattern detection is independent of Apple's Speech locale/model availability. If the local speech model or Speech Recognition permission is unavailable, clap/yell/laugh detection remains active after microphone permission is granted; only Winner/Smart phrase recognition is unavailable. No cloud fallback is used.
- Facial detection uses combinations of MediaPipe Face Landmarker blendshapes for Sad and Happy. Gesture detection uses MediaPipe Hand Landmarker for Thumbs Up and a camera-facing Victory Sign. Both camera methods have independent toggles and local inference.
- Temporary detections use rule-configured durations (currently 2.4–2.6 seconds). Super Saiyan and Evil Transformation are indefinite and remain active until the Victory Sign. The stop action is data-driven and stops all active effects in Voice → `plays-indefinitely` without starting another effect.
- All visual effects keep their required non-silent audio cues. Adding detection rules is intended to be configuration-driven; detector logic and UI should not hardcode rule-to-effect mappings.
- Historical v0.21 test note: phrase-router tests were removed in v0.22.0. The current `npm run test:detection-system` suite covers the active acoustic-only Voice rules, facial blendshapes, gesture classification, durations, stop behavior, and the mandatory audio-cue contract. Swift framework compilation and live hardware calibration still require the target Mac.


## v0.22.0 — acoustic-only Voice and redesigned facial reactions (superseded by v0.22.1)

- Removed the Winner and Smart spoken-phrase effects, their detection IDs, the phrase matcher/router, and the optional Apple Speech framework branch. Voice detection is microphone-acoustic only: hand clap, sustained yell, and strict rhythmic evil laugh. The native helper bundle is now named `LiveFXMicrophoneHelper` and links Foundation/AVFoundation only. It emits RMS, peak, and zero-crossing rate; never raw audio or transcripts.
- Tightened Evil Transformation to require at least six strong voiced pulses (RMS ≥ 0.12), bounded pulse length (90–180 ms), a controlled zero-crossing range (0.04–0.19), crest factor ≤ 2.9, short gaps, and consistent rhythm across the six pulses. Its confidence gate is 0.93 and per-rule cooldown is 9 seconds. The yell detector still requires a continuous held yell; short laugh gaps re-arm it. These are conservative heuristics, not a semantic speech classifier; real microphone calibration is still required.
- Happy now activates from a bilateral smile score ≥ 0.68 plus bilateral cheek activation ≥ 0.24; eye squint/open mouth increase confidence but are not mandatory. Its output is a large SVG grin anchored to the live mouth landmarks.
- Sad requires a bilateral frown, raised inner brows, and additional mouth/brow tension. Its output shows oversized animated crying eyes and falling tears anchored to the live eye landmarks; its non-silent audio cue is a short synthesized D-minor pad with a descending melody. Both facial effects last 3 seconds and use configured confidence/stability thresholds.
- The face-pose smoothing step now carries the mouth anchor as well as the eye/horn anchors, keeping the smile aligned across frames.
- The detection catalog now contains 7 rules: 3 Voice, 2 Facial, and 2 Gesture rules (6 effect rules plus the Victory Sign stop-only action). Temporary detections are Applause (2.6 s), Happy/Sad (3.0 s), and Thumbs Up (2.4 s).
- Removed the obsolete spoken-command test suite. `npm run test:detection-system` now verifies the revised rule totals, non-silent audio cue coverage, six-pulse evil-laugh positive case, ordinary-volume/fewer/irregular-pulse negative cases, expression combinations, mouth-anchor mapping, stop behavior, and hand gestures.
- Focused TypeScript compilation and synthetic tests pass in the Linux development environment. Actual Swift framework linking, camera/microphone calibration, and Electron runtime testing still require the target Mac.


## v0.22.1 — facial threshold tuning and stricter evil laugh (current)

- Happy and Sad expression thresholds are now declared in each facial rule's `facialTuning` object. `validateDetectionRules` verifies expression/tuning agreement and validates every numeric blendshape threshold in the 0–1 range.
- Happy requires a bilateral smile (each mouth-side score at least 0.58, average at least 0.68) and bilateral cheek raise (each side at least 0.16, average at least 0.22). The detector returns a confidence at or above the rule gate for a qualifying combination, and stronger smiles/cheek activation increase confidence.
- Sad requires bilateral frown (each side at least 0.22, average at least 0.30), raised inner brows at least 0.22, and supporting brow/lip tension at least 0.12. A one-sided frown is not accepted.
- The Happy grin is enlarged to 1.9× the tracked mouth width. Sad crying eyes are enlarged to 1.8× the tracked eye width; animated tears remain face-anchored. Sad plays a 2.9-second synthesized D-minor pad and descending melody alongside its 3-second overlay.
- Evil Transformation now requires RMS ≥ 0.14, zero-crossing rate 0.055–0.17, crest factor ≤ 2.6, six 95–160 ms voiced pulses, 55–145 ms gaps, pulse intervals ≤ 290 ms, and mean interval deviation ≤ 28 ms. Its confidence gate is 0.97 and cooldown is 12 seconds. These are acoustic heuristics and still require microphone/room calibration; they are not semantic recognition of laughter.
- The active catalog remains 7 detection rules (6 effects plus the Victory Sign stop-only action). Winner and Smart are removed. The focused suite additionally tests facial threshold-boundary confidence, left/right symmetry, invalid config thresholds, and the stricter synthetic laugh pattern.
