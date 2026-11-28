import { app, BrowserWindow, ipcMain, session } from "electron";
import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { NativeMicrophoneDetectionService } from "./services/native-microphone-detection-service";
import { NeuralTtsService } from "./services/neural-tts-service";
import { DetectionRegistry } from "../core/detection/detection-registry";
import { DetectionService } from "../core/detection/detection-service";
import { AudioPatternDetector } from "../core/detection/audio-pattern-detector";
import type { DetectionMethod, DetectionRuleId, DetectionSettings, MicrophoneDetectionState, AudioDetectionRecognized, AudioInputFeatures } from "../shared/contracts";
import { EventBus } from "../shared/event-bus";
import { EffectRegistry } from "../core/effects/effect-registry";
import { EffectService } from "../core/effects/effect-service";
import { TikTokConnector } from "../modules/tiktok/tiktok-connector";
import { LiveTikTokConnector } from "../modules/tiktok/live-tiktok-connector";
import type { CameraDeviceInfo, LiveEvent, EffectId, SpeechSettings, SpeechVoiceInfo } from "../shared/contracts";

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let controlWindow: BrowserWindow | null = null;
  let outputWindow: BrowserWindow | null = null;
  let shutdownServer: Server | null = null;
  let isShuttingDown = false;
  let isSessionRunning = false;
  let cameraZoom = 1.0;
  let cameraDevices: CameraDeviceInfo[] = [];
  let selectedCameraDeviceId: string | null = null;
  let lastHeartGestureAt = 0;
  let speechSettings: SpeechSettings = { enabled: false, voiceURI: null, rate: 1, volume: 1 };
  let speechVoices: SpeechVoiceInfo[] = [];
  let speechStatus = "Comment voice is off.";
  let microphoneDetectionService: NativeMicrophoneDetectionService | null = null;
  let detectionSettings: DetectionSettings = { voice: false, facial: false, gesture: false };

  const eventBus = new EventBus<LiveEvent>();
  const neuralTtsService = new NeuralTtsService();
  const effects = new EffectRegistry();
  const effectService = new EffectService(effects, eventBus);
  const detectionRegistry = new DetectionRegistry();
  const detectionService = new DetectionService(detectionRegistry, effectService);
  const audioPatternDetector = new AudioPatternDetector();
  const connector: TikTokConnector = new LiveTikTokConnector(eventBus);
  const shutdownPort = Number(process.env.LIVEFX_SHUTDOWN_PORT || 47831);
  const shutdownToken = process.env.LIVEFX_SHUTDOWN_TOKEN || "";

  function publishDetectionSettings() {
    for (const window of [controlWindow, outputWindow]) {
      if (window && !window.isDestroyed()) window.webContents.send("detection:settings-changed", { ...detectionSettings });
    }
  }

  function updateDetectionSetting(method: DetectionMethod, enabled: boolean) {
    detectionSettings = { ...detectionSettings, [method]: enabled };
    publishDetectionSettings();
  }

  function createWindows() {
    const preload = join(__dirname, "../preload/index.js");

    controlWindow = new BrowserWindow({
      width: 1180, height: 820, title: "LiveFX Control Panel",
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false }
    });
    controlWindow.on("closed", () => {
      microphoneDetectionService?.stop();
      controlWindow = null;
    });
    outputWindow = new BrowserWindow({
      width: 540, height: 960, useContentSize: true,
      minWidth: 360, minHeight: 640,
      title: "LiveFX Portrait Output · 9:16",
      backgroundColor: "#000000",
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false }
    });
    // TikTok/OBS output must remain a true vertical canvas even when the user
    // resizes the preview window. This is a content-area ratio on macOS.
    outputWindow.setAspectRatio(9 / 16);

    if (process.env.ELECTRON_RENDERER_URL) {
      controlWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}/control.html`);
      outputWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}/output.html`);
    } else {
      controlWindow.loadFile(join(__dirname, "../renderer/control.html"));
      outputWindow.loadFile(join(__dirname, "../renderer/output.html"));
    }
  }

  function closeShutdownServer(): Promise<void> {
    if (!shutdownServer?.listening) return Promise.resolve();
    const server = shutdownServer;
    shutdownServer = null;
    return new Promise((resolve) => server.close(() => resolve()));
  }

  async function shutdownApplication(reason: string) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.info(`[LiveFX] Graceful shutdown requested (${reason}).`);

    // Disconnect external event sources before closing renderer windows.
    try {
      await connector.disconnect();
    } catch (error) {
      console.error("[LiveFX] TikTok connector shutdown failed:", error);
    }

    microphoneDetectionService?.dispose();
    audioPatternDetector.reset();
    effectService.stopAllIndefiniteEffects("application-shutdown");
    microphoneDetectionService = null;
    await closeShutdownServer();

    for (const window of [controlWindow, outputWindow]) {
      if (window && !window.isDestroyed()) window.close();
    }
    controlWindow = null;
    outputWindow = null;
    app.quit();
  }

  function startShutdownServer() {
    shutdownServer = createServer((request, response) => {
      if (request.method !== "POST" || request.url !== "/shutdown") {
        response.writeHead(404).end("Not found");
        return;
      }
      if (!shutdownToken) {
        response.writeHead(503).end("Shutdown endpoint is not configured");
        return;
      }

      const supplied = Buffer.from(request.headers.authorization?.replace(/^Bearer\s+/i, "") || "");
      const expected = Buffer.from(shutdownToken);
      const authorized = supplied.length === expected.length && timingSafeEqual(supplied, expected);
      if (!authorized) {
        response.writeHead(401).end("Unauthorized");
        return;
      }

      response.writeHead(202, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("LiveFX graceful shutdown accepted");
      setTimeout(() => void shutdownApplication("stop script"), 75);
    });

    shutdownServer.on("error", (error) => {
      console.error("[LiveFX] Shutdown endpoint failed:", error);
    });
    shutdownServer.listen(shutdownPort, "127.0.0.1", () => {
      console.info(`[LiveFX] Local shutdown endpoint listening on 127.0.0.1:${shutdownPort}.`);
    });
  }

  app.whenReady().then(() => {
    // Keep Chromium media permissions scoped to the Output camera renderer.
    // The native microphone helper owns its microphone permission independently;
    // neither renderer receives raw microphone access.
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
      if (permission === "media") {
        const mediaTypes = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
        const isOutputWindow = outputWindow && webContents.id === outputWindow.webContents.id;
        const allowCamera = Boolean(isOutputWindow && (mediaTypes.length === 0 || mediaTypes.includes("video")) && !mediaTypes.includes("audio"));
        callback(allowCamera);
        return;
      }
      if (permission === "camera") {
        callback(Boolean(outputWindow && webContents.id === outputWindow.webContents.id));
        return;
      }
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
      if (permission === "media") {
        return Boolean(outputWindow && webContents.id === outputWindow.webContents.id);
      }
      if (permission === "camera") return Boolean(outputWindow && webContents.id === outputWindow.webContents.id);
      return false;
    });

    const helperExecutable = join(app.getAppPath(), "native", "build", "LiveFXMicrophoneHelper.app", "Contents", "MacOS", "LiveFXMicrophoneHelper");
    microphoneDetectionService = new NativeMicrophoneDetectionService(
      helperExecutable,
      (state: MicrophoneDetectionState) => {
        if (!state.active && detectionSettings.voice) {
          updateDetectionSetting("voice", false);
          audioPatternDetector.reset();
        }
        if (controlWindow && !controlWindow.isDestroyed()) {
          controlWindow.webContents.send("microphone-detection:state", state);
        }
      },
      (features: AudioInputFeatures) => {
        if (!detectionSettings.voice) return;
        for (const match of audioPatternDetector.process(features)) {
          const { ruleId, confidence } = match;
          const result = detectionService.activate(ruleId, `audio:${ruleId}:${Math.round(features.at)}`, confidence);
          const rule = detectionRegistry.get(ruleId);
          if (result.triggered && rule?.effectId && controlWindow && !controlWindow.isDestroyed()) {
            const triggerLabel = ruleId === "voice.super-saiyan-yell" ? "Long powerful AHHH yell"
              : ruleId === "voice.evil-laugh" ? "Exaggerated evil laugh"
              : "Hand clap detected";
            controlWindow.webContents.send("audio-detection:recognized", {
              ruleId, effectId: rule.effectId, effectName: rule.name, triggerLabel
            } satisfies AudioDetectionRecognized);
          }
        }
      }
    );

    startShutdownServer();
    createWindows();

    ipcMain.handle("session:start", async () => {
      if (isShuttingDown) throw new Error("LiveFX is shutting down.");
      if (!isSessionRunning) {
        isSessionRunning = true;
        eventBus.emit({ type: "system.message", message: "LiveFX session started. TikTok remains disconnected until you click Connect.", at: Date.now() });
      }
      return { status: "running", message: "LiveFX session is running." };
    });
    ipcMain.handle("session:stop", async () => {
      microphoneDetectionService?.stop();
      audioPatternDetector.reset();
      detectionSettings = { voice: false, facial: false, gesture: false };
      detectionService.reset();
      publishDetectionSettings();
      effectService.stopAllIndefiniteEffects("session-stopped");
      if (isSessionRunning) {
        try { await connector.disconnect(); } catch (error) { console.error("[LiveFX] Connector stop failed:", error); }
        isSessionRunning = false;
        eventBus.emit({ type: "system.message", message: "LiveFX session stopped. The Control Panel remains open.", at: Date.now() });
      }
      return { status: "stopped", message: "LiveFX session is stopped. You can start it again from this panel." };
    });
    ipcMain.handle("session:status", () => ({ status: isSessionRunning ? "running" : "stopped", message: isSessionRunning ? "LiveFX session is running." : "LiveFX session is stopped." }));
    ipcMain.handle("microphone-detection:start", (event) => {
      if (!controlWindow || event.sender.id !== controlWindow.webContents.id) throw new Error("Only the Control Panel can start microphone voice detection.");
      if (!isSessionRunning) throw new Error("Start the LiveFX session before enabling microphone voice detection.");
      const result = microphoneDetectionService?.start() ?? { ok: false, message: "The native audio-detection service is unavailable." };
      if (result.ok) updateDetectionSetting("voice", true);
      return result;
    });
    ipcMain.handle("microphone-detection:stop", (event) => {
      if (controlWindow && event.sender.id !== controlWindow.webContents.id) throw new Error("Only the Control Panel can stop microphone voice detection.");
      microphoneDetectionService?.stop();
      audioPatternDetector.reset();
      updateDetectionSetting("voice", false);
      return { ok: true };
    });
    ipcMain.handle("detection:settings:get", () => ({ ...detectionSettings }));
    ipcMain.handle("detection:settings:set", (event, method: "facial" | "gesture", enabled: boolean) => {
      if (!controlWindow || event.sender.id !== controlWindow.webContents.id) throw new Error("Only the Control Panel can change detection settings.");
      if (method !== "facial" && method !== "gesture") throw new Error("Voice detection must be enabled through its microphone permission control.");
      if (typeof enabled !== "boolean") throw new Error("Detection setting must be a boolean.");
      if (enabled && !isSessionRunning) throw new Error("Start LiveFX before enabling camera detection.");
      updateDetectionSetting(method, enabled);
      return { ...detectionSettings };
    });
    ipcMain.handle("detection:rules:list", () => detectionRegistry.listSummaries());
    ipcMain.handle("detection:notify", (event, ruleId: DetectionRuleId, confidence: number, sourceEventId: string) => {
      if (!outputWindow || event.sender.id !== outputWindow.webContents.id) throw new Error("Only the Effects Output window can publish camera detections.");
      const rule = detectionRegistry.get(ruleId);
      if (!rule || (rule.method !== "facial" && rule.method !== "gesture")) return { ok: false, triggered: false };
      if (!detectionSettings[rule.method] || !isSessionRunning) return { ok: false, triggered: false };
      if (typeof sourceEventId !== "string" || sourceEventId.length < 1 || sourceEventId.length > 180 ||
          typeof confidence !== "number" || !Number.isFinite(confidence)) return { ok: false, triggered: false };
      const result = detectionService.activate(ruleId, sourceEventId, confidence);
      return { ok: result.accepted, triggered: result.triggered };
    });

    ipcMain.handle("app:quit", async () => { void shutdownApplication("control-panel-quit"); return { ok: true }; });

    ipcMain.handle("tiktok:connect", async (_event, username?: string) => {
      if (!isSessionRunning) throw new Error("Start the LiveFX session before connecting TikTok.");
      if (typeof username !== "string" || !username.trim()) {
        throw new Error("Enter a TikTok @username before connecting.");
      }
      await connector.connect(username);
      return connector.status();
    });
    ipcMain.handle("tiktok:disconnect", async () => {
      await connector.disconnect();
      return connector.status();
    });
    ipcMain.handle("tiktok:status", () => connector.status());
    ipcMain.handle("camera:zoom:get", () => cameraZoom);
    ipcMain.handle("camera:zoom:set", (_event, requestedZoom: number) => {
      if (typeof requestedZoom !== "number" || !Number.isFinite(requestedZoom)) {
        throw new Error("Camera zoom must be a finite number.");
      }
      cameraZoom = Math.max(0.5, Math.min(1.5, requestedZoom));
      if (outputWindow && !outputWindow.isDestroyed()) {
        outputWindow.webContents.send("camera:zoom-changed", cameraZoom);
      }
      return { zoom: cameraZoom };
    });
    ipcMain.handle("camera:devices:get", () => cameraDevices);
    ipcMain.handle("camera:devices:publish", (event, devices: CameraDeviceInfo[]) => {
      if (outputWindow && event.sender.id !== outputWindow.webContents.id) {
        throw new Error("Only the Effects Output window can publish camera devices.");
      }
      const validDevices = Array.isArray(devices) ? devices
        .filter(device => device && typeof device.deviceId === "string" && typeof device.label === "string")
        .slice(0, 32)
        .map(device => ({
          deviceId: device.deviceId.slice(0, 512),
          label: device.label.slice(0, 160),
          source: device.source === "iphone-continuity" ? "iphone-continuity" as const : "camera" as const
        })) : [];
      cameraDevices = validDevices;
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send("camera:devices-changed", cameraDevices);
      }
      return { ok: true };
    });
    ipcMain.handle("camera:devices:refresh", () => {
      if (outputWindow && !outputWindow.isDestroyed()) outputWindow.webContents.send("camera:devices-refresh");
      return { ok: true };
    });
    ipcMain.handle("camera:device:get", () => selectedCameraDeviceId);
    ipcMain.handle("camera:device:set", (_event, requestedDeviceId: string | null) => {
      if (requestedDeviceId !== null && (typeof requestedDeviceId !== "string" || requestedDeviceId.length > 512)) {
        throw new Error("Invalid camera device selection.");
      }
      if (requestedDeviceId && !cameraDevices.some(device => device.deviceId === requestedDeviceId)) {
        throw new Error("That camera is no longer available. Refresh the camera list and choose an available input.");
      }
      selectedCameraDeviceId = requestedDeviceId || null;
      if (outputWindow && !outputWindow.isDestroyed()) {
        outputWindow.webContents.send("camera:device-changed", selectedCameraDeviceId);
      }
      return { deviceId: selectedCameraDeviceId };
    });
    ipcMain.handle("speech:settings:get", () => speechSettings);
    ipcMain.handle("speech:settings:set", (_event, requested: SpeechSettings) => {
      if (!requested || typeof requested.enabled !== "boolean") {
        throw new Error("Invalid comment speech settings.");
      }
      if (requested.voiceURI !== null && (typeof requested.voiceURI !== "string" || requested.voiceURI.length > 512)) {
        throw new Error("Invalid speech voice selection.");
      }
      const clamp = (value: unknown, min: number, max: number, fallback: number) =>
        typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
      speechSettings = {
        enabled: requested.enabled,
        voiceURI: requested.voiceURI,
        rate: clamp(requested.rate, 0.75, 1.35, 1),
        volume: clamp(requested.volume, 0, 1, 1)
      };
      if (outputWindow && !outputWindow.isDestroyed()) {
        outputWindow.webContents.send("speech:settings-changed", speechSettings);
      }
      return speechSettings;
    });
    ipcMain.handle("speech:voices:get", () => speechVoices);
    ipcMain.handle("speech:voices:publish", (event, requestedVoices: SpeechVoiceInfo[]) => {
      if (outputWindow && event.sender.id !== outputWindow.webContents.id) {
        throw new Error("Only the Effects Output window can publish available speech voices.");
      }
      speechVoices = Array.isArray(requestedVoices) ? requestedVoices.slice(0, 100)
        .filter(voice => voice && typeof voice.voiceURI === "string" && typeof voice.name === "string")
        .map(voice => ({
          voiceURI: voice.voiceURI.slice(0, 512),
          name: voice.name.slice(0, 120),
          lang: typeof voice.lang === "string" ? voice.lang.slice(0, 40) : "",
          isDefault: Boolean(voice.isDefault)
        })) : [];
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send("speech:voices-changed", speechVoices);
      }
      return { ok: true };
    });
    ipcMain.handle("speech:status:publish", (event, requestedStatus: string) => {
      if (outputWindow && event.sender.id !== outputWindow.webContents.id) {
        throw new Error("Only the Effects Output window can publish speech status.");
      }
      speechStatus = typeof requestedStatus === "string" ? requestedStatus.slice(0, 180) : "Speech status unavailable.";
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send("speech:status-changed", speechStatus);
      }
      return { ok: true };
    });
    ipcMain.handle("speech:status:get", () => speechStatus);
    ipcMain.handle("speech:test", () => {
      if (outputWindow && !outputWindow.isDestroyed()) {
        outputWindow.webContents.send("speech:test");
        return { ok: true };
      }
      return { ok: false };
    });
    ipcMain.handle("speech:synthesize", (event, text: string, voiceURI: string | null, rate: number) => {
      if (outputWindow && event.sender.id !== outputWindow.webContents.id) {
        throw new Error("Only the Effects Output window can synthesize speech.");
      }
      return neuralTtsService.synthesize(text, voiceURI, rate);
    });
    ipcMain.handle("gesture:heart-detected", () => {
      const at = Date.now();
      if (at - lastHeartGestureAt < 1200) return { ok: false };
      lastHeartGestureAt = at;
      eventBus.emit({ type: "gesture.heart.detected", at });
      return { ok: true };
    });

    ipcMain.handle("effects:list", () => effects.list());
    ipcMain.handle("effects:trigger", (_event, id: EffectId) => {
      // EffectService owns validation, trigger IDs, and domain event publication.
      return effectService.trigger(id);
    });
    ipcMain.handle("events:simulate", (_event, event: LiveEvent) => {
      eventBus.emit(event);
      return { ok: true };
    });

    eventBus.subscribe((event) => {
      for (const window of [controlWindow, outputWindow]) {
        if (window && !window.isDestroyed()) window.webContents.send("live:event", event);
      }
    });

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0 && !isShuttingDown) createWindows();
    });
  });

  app.on("before-quit", (event) => {
    if (!isShuttingDown) {
      event.preventDefault();
      void shutdownApplication("application-quit");
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") void shutdownApplication("all-windows-closed");
  });
}
