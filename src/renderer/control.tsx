import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { CameraDeviceInfo, DetectionRuleSummary, DetectionSettings, EffectDefinition, GenkidamaSettings, GenkidamaState, LiveEvent, SaiyanHairCalibration, TikTokStatus, SpeechSettings, SpeechVoiceInfo, MicrophoneDetectionState, AudioDetectionRecognized } from "../shared/contracts";
import { EffectAudioEngine } from "./services/effect-audio-engine";
import "./styles.css";

function ControlPanel() {
  const [status, setStatus] = useState<TikTokStatus>("disconnected");
  const [tiktokUsername, setTiktokUsername] = useState<string>(() => localStorage.getItem("livefx.tiktokUsername") ?? "fran.tardencilla");
  const [sessionStatus, setSessionStatus] = useState<"stopped" | "running">("stopped");
  const [sessionMessage, setSessionMessage] = useState("LiveFX session is stopped");
  const [statusMessage, setStatusMessage] = useState("TikTok connector not started");
  const [effects, setEffects] = useState<EffectDefinition[]>([]);
  const effectDefinitionsRef = useRef<Map<string, EffectDefinition>>(new Map());
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [cameraZoom, setCameraZoom] = useState(1.0);
  const [cameraDevices, setCameraDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedCameraDeviceId, setSelectedCameraDeviceId] = useState("");
  const [cameraSwitching, setCameraSwitching] = useState(false);
  const [cameraSourceMessage, setCameraSourceMessage] = useState("Waiting for the camera list…");
  const [speechSettings, setSpeechSettings] = useState<SpeechSettings>({ enabled: false, voiceURI: null, rate: 1, volume: 1 });
  const [speechVoices, setSpeechVoices] = useState<SpeechVoiceInfo[]>([]);
  const [speechStatus, setSpeechStatus] = useState("Comment voice is off.");
  const [microphoneDetectionEnabled, setMicrophoneDetectionEnabled] = useState(false);
  const [microphoneDetectionState, setMicrophoneDetectionState] = useState<MicrophoneDetectionState>({
    kind: "off", active: false, message: "Microphone detection is off. The microphone is not being used."
  });
  const [lastAudioDetection, setLastAudioDetection] = useState("None yet");
  const [detectionSettings, setDetectionSettings] = useState<DetectionSettings>({ voice: false, facial: false, gesture: false });
  const [detectionRules, setDetectionRules] = useState<DetectionRuleSummary[]>([]);
  const [detectionSettingsMessage, setDetectionSettingsMessage] = useState("Camera detections are off.");
  const [hairCalibration, setHairCalibration] = useState<SaiyanHairCalibration>({ scale: 1.0, offsetX: 0, offsetY: 0, depth: 0, rotationDeg: 0 });
  const [genkidamaSettings, setGenkidamaSettings] = useState<GenkidamaSettings>({ requiredComments: 10, attackVideoPath: null });
  const [genkidamaState, setGenkidamaState] = useState<GenkidamaState>("IDLE");
  const [genkidamaTestStreamActive, setGenkidamaTestStreamActive] = useState(false);
  const superSaiyanActiveRef = useRef(false);
  const effectAudioRef = useRef<EffectAudioEngine | null>(null);

  useEffect(() => {
    window.livefx.getTikTokStatus().then(result => { setStatus(result.status); setStatusMessage(result.message ?? ""); });
    window.livefx.getSessionStatus().then(result => { setSessionStatus(result.status); setSessionMessage(result.message); });
    window.livefx.getCameraZoom().then(setCameraZoom).catch(error => console.warn("[LiveFX] Could not read camera zoom:", error));
    window.livefx.getSpeechSettings().then(setSpeechSettings).catch(error => console.warn("[LiveFX] Could not read speech settings:", error));
    window.livefx.getSpeechVoices().then(setSpeechVoices).catch(error => console.warn("[LiveFX] Could not read speech voices:", error));
    window.livefx.getSpeechStatus().then(setSpeechStatus).catch(error => console.warn("[LiveFX] Could not read speech status:", error));
    const unsubscribeSpeechSettings = window.livefx.onSpeechSettingsChanged(setSpeechSettings);
    const unsubscribeSpeechVoices = window.livefx.onSpeechVoicesChanged(setSpeechVoices);
    const unsubscribeSpeechStatus = window.livefx.onSpeechStatusChanged(setSpeechStatus);
    const unsubscribeMicrophoneDetectionState = window.livefx.onMicrophoneDetectionStateChanged((state: MicrophoneDetectionState) => {
      setMicrophoneDetectionState(state);
      setMicrophoneDetectionEnabled(state.active);
    });
    const unsubscribeAudioDetectionRecognized = window.livefx.onAudioDetectionRecognized((recognized: AudioDetectionRecognized) => {
      setLastAudioDetection(`${recognized.effectName} · “${recognized.triggerLabel}”`);
    });
    window.livefx.getDetectionSettings().then(settings => setDetectionSettings(settings)).catch(error => console.warn("[LiveFX] Could not read detection settings:", error));
    window.livefx.listDetectionRules().then(setDetectionRules).catch(error => console.warn("[LiveFX] Could not read detection rules:", error));
    window.livefx.getHairCalibration().then(setHairCalibration).catch(() => undefined);
    const unsubscribeHairCalibration = window.livefx.onHairCalibrationChanged(setHairCalibration);
    window.livefx.getGenkidamaSettings().then(loaded => {
      setGenkidamaSettings(loaded);
      effectAudioRef.current?.setAuraVolume(loaded.auraVolume ?? 0.03);
    }).catch(() => undefined);
    const unsubscribeGenkidamaSettings = window.livefx.onGenkidamaSettingsChanged(updated => {
      setGenkidamaSettings(updated);
      effectAudioRef.current?.setAuraVolume(updated.auraVolume ?? 0.03);
    });
    const unsubscribeGenkidamaState = window.livefx.onGenkidamaStateChanged(setGenkidamaState);
    const unsubscribeSaiyanAudioSuppressed = window.livefx.onSaiyanAudioSuppressed(suppressed => {
      if (suppressed) {
        effectAudioRef.current?.pauseSaiyanAura();
      } else if (superSaiyanActiveRef.current) {
        effectAudioRef.current?.resumeSaiyanAura();
      }
    });
    const unsubscribeDetectionSettings = window.livefx.onDetectionSettingsChanged(settings => setDetectionSettings(settings));
    window.livefx.getCameraDevices().then(devices => {
      setCameraDevices(devices);
      setCameraSourceMessage(devices.some(device => device.source === "iphone-continuity")
        ? "iPhone Continuity Camera detected. Select it to use your iPhone."
        : devices.length > 0
          ? "Camera inputs detected. Connect your iPhone with Continuity Camera enabled, then refresh the list."
          : "Start LiveFX to detect cameras. Your iPhone will appear here when macOS makes it available.");
    }).catch(error => console.warn("[LiveFX] Could not read camera devices:", error));
    window.livefx.getCameraDevice().then(deviceId => setSelectedCameraDeviceId(deviceId ?? "")).catch(error => console.warn("[LiveFX] Could not read camera selection:", error));
    const unsubscribeCameraDevices = window.livefx.onCameraDevicesChanged(devices => {
      setCameraDevices(devices);
      setCameraSourceMessage(devices.some(device => device.source === "iphone-continuity")
        ? "iPhone Continuity Camera detected. Select it to use your iPhone."
        : "No iPhone detected yet. Connect it with Continuity Camera enabled, then refresh the list.");
    });
    window.livefx.refreshCameraDevices().catch(error => console.warn("[LiveFX] Could not refresh camera devices:", error));
    window.livefx.listEffects().then(definitions => {
      effectDefinitionsRef.current = new Map(definitions.map(definition => [definition.id, definition]));
      setEffects(definitions);
    });
    const unsubscribeEffectsChanged = window.livefx.onEffectsChanged(definitions => {
      effectDefinitionsRef.current = new Map(definitions.map(definition => [definition.id, definition]));
      setEffects(definitions);
    });
    const unsubscribe = window.livefx.onLiveEvent(event => {
      setEvents(previous => [event, ...previous].slice(0, 80));
      if (event.type === "effect.triggered") {
        if (event.effectId === "super-saiyan") superSaiyanActiveRef.current = true;
        const definition = effectDefinitionsRef.current.get(event.effectId);
        if (definition) {
          const playMusic = event.effectId === "super-saiyan"
            ? (event.ruleId === "voice.sustained-yell" || event.ruleId === "gesture.arms-crossed")
            : true;
          if (playMusic) effectAudioRef.current?.play(definition.audioCue, { playMusic: true });
        }
      }
      if (event.type === "effect.stopped") {
        if (event.effectId === "super-saiyan") {
          superSaiyanActiveRef.current = false;
          effectAudioRef.current?.stop("super-saiyan");
        }
      }
      if (event.type === "gesture.heart.detected") effectAudioRef.current?.play("heart");
    });
    return () => {
      unsubscribe();
      unsubscribeCameraDevices();
      unsubscribeSpeechSettings();
      unsubscribeSpeechVoices();
      unsubscribeSpeechStatus();
      unsubscribeMicrophoneDetectionState();
      unsubscribeAudioDetectionRecognized();
      unsubscribeDetectionSettings();
      unsubscribeHairCalibration();
      unsubscribeGenkidamaSettings();
      unsubscribeGenkidamaState();
      unsubscribeSaiyanAudioSuppressed();
      unsubscribeEffectsChanged();
      effectAudioRef.current?.dispose();
      effectAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!genkidamaTestStreamActive) return;
    if (genkidamaState === "READY_TO_THROW" || genkidamaState === "ATTACK_RELEASED") {
      setGenkidamaTestStreamActive(false);
      return;
    }
    if (genkidamaState !== "COLLECTING_ENERGY") return;

    const timer = window.setInterval(() => {
      void simulateComment();
    }, 420);
    return () => window.clearInterval(timer);
  }, [genkidamaTestStreamActive, genkidamaState]);

  async function startSession() {
    effectAudioRef.current ??= new EffectAudioEngine();
    effectAudioRef.current.setAuraVolume(genkidamaSettings.auraVolume ?? 0.03);
    effectAudioRef.current.unlock();
    const result = await window.livefx.startSession();
    setSessionStatus(result.status); setSessionMessage(result.message);
  }
  async function stopSession() {
    superSaiyanActiveRef.current = false;
    effectAudioRef.current?.stop();
    await window.livefx.stopMicrophoneDetection();
    setMicrophoneDetectionEnabled(false);
    setMicrophoneDetectionState({ kind: "off", active: false, message: "Microphone detection stopped with the LiveFX session." });
    const result = await window.livefx.stopSession();
    setSessionStatus(result.status); setSessionMessage(result.message);
    setStatus("disconnected"); setStatusMessage("TikTok connector disconnected");
  }

  async function updateSpeechSettings(patch: Partial<SpeechSettings>) {
    const next = { ...speechSettings, ...patch };
    setSpeechSettings(next);
    try {
      const saved = await window.livefx.setSpeechSettings(next);
      setSpeechSettings(saved);
    } catch (error) {
      console.error("[LiveFX] Could not update comment speech settings:", error);
      setSpeechStatus(error instanceof Error ? error.message : "Could not update comment voice settings.");
    }
  }

  async function testCommentVoice() {
    try {
      await window.livefx.testSpeech();
    } catch (error) {
      console.error("[LiveFX] Speech test failed:", error);
      setSpeechStatus(error instanceof Error ? error.message : "Could not test comment voice.");
    }
  }

  async function updateMicrophoneDetection(enabled: boolean) {
    if (!enabled) {
      await window.livefx.stopMicrophoneDetection();
      setMicrophoneDetectionEnabled(false);
      setMicrophoneDetectionState({ kind: "off", active: false, message: "Microphone detection is off. The microphone is not being used." });
      return;
    }

    if (sessionStatus !== "running") {
      setMicrophoneDetectionState({ kind: "error", active: false, message: "Start the LiveFX session before enabling microphone detection." });
      return;
    }

    // Unlock each effect cue from the explicit user gesture. The native helper
    // owns mic capture; this renderer only receives recognized command events.
    effectAudioRef.current ??= new EffectAudioEngine();
    effectAudioRef.current.setAuraVolume(genkidamaSettings.auraVolume ?? 0.03);
    effectAudioRef.current.unlock();
    setMicrophoneDetectionEnabled(true);
    setMicrophoneDetectionState({ kind: "starting", active: true, message: "Starting microphone acoustic-pattern detection…" });
    try {
      const result = await window.livefx.startMicrophoneDetection();
      if (!result.ok) {
        setMicrophoneDetectionEnabled(false);
        setMicrophoneDetectionState({ kind: "unsupported", active: false, message: result.message });
      } else {
        setMicrophoneDetectionState({ kind: "starting", active: true, message: result.message });
      }
    } catch (error) {
      setMicrophoneDetectionEnabled(false);
      setMicrophoneDetectionState({ kind: "error", active: false, message: error instanceof Error ? error.message : "Could not start native microphone detection." });
    }
  }

  async function updateCameraDetection(method: "facial" | "gesture", enabled: boolean) {
    setDetectionSettingsMessage(enabled ? `Enabling ${method} detection…` : `Disabling ${method} detection…`);
    try {
      const settings = await window.livefx.setDetectionEnabled(method, enabled);
      setDetectionSettings(settings);
      setDetectionSettingsMessage(`${method === "facial" ? "Facial" : "Gesture"} detection ${enabled ? "enabled" : "disabled"}.`);
    } catch (error) {
      setDetectionSettingsMessage(error instanceof Error ? error.message : `Could not update ${method} detection.`);
    }
  }

  function updateCameraZoom(value: number) {
    setCameraZoom(value);
    void window.livefx.setCameraZoom(value).then(result => setCameraZoom(result.zoom)).catch(error => {
      console.error("[LiveFX] Could not update camera zoom:", error);
    });
  }

  async function updateCameraDevice(value: string) {
    setCameraSwitching(true);
    setCameraSourceMessage(value ? "Switching camera input…" : "Switching to the system default camera…");
    try {
      const result = await window.livefx.setCameraDevice(value || null);
      setSelectedCameraDeviceId(result.deviceId ?? "");
      const selected = cameraDevices.find(device => device.deviceId === result.deviceId);
      setCameraSourceMessage(selected
        ? `${selected.source === "iphone-continuity" ? "iPhone Continuity Camera" : "Camera"} selected. Output is switching inputs.`
        : "System default camera selected. Output is switching inputs.");
    } catch (error) {
      console.error("[LiveFX] Could not switch camera:", error);
      setCameraSourceMessage(error instanceof Error ? error.message : "Could not switch camera.");
    } finally {
      setCameraSwitching(false);
    }
  }

  function refreshCameraList() {
    setCameraSourceMessage("Refreshing camera list…");
    void window.livefx.refreshCameraDevices().catch(error => {
      console.error("[LiveFX] Could not refresh camera devices:", error);
      setCameraSourceMessage("Could not refresh camera list.");
    });
  }

  async function connect() {
    setStatus("connecting");
    setStatusMessage(`Connecting to @${tiktokUsername.replace(/^@/, "")}…`);
    try {
      const result = await window.livefx.connectTikTok(tiktokUsername);
      setStatus(result.status);
      setStatusMessage(result.message ?? "");
    } catch (error) {
      setStatus("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not connect to TikTok LIVE.");
    }
  }
  async function disconnect() {
    const result = await window.livefx.disconnectTikTok();
    setStatus(result.status); setStatusMessage(result.message ?? "");
  }

  async function triggerEffect(effectId: EffectDefinition["id"]) {
    const definition = effectDefinitionsRef.current.get(effectId) ?? effects.find(item => item.id === effectId);
    // Trigger the sound immediately in the click gesture; IPC is independent.
    if (definition) {
      effectAudioRef.current ??= new EffectAudioEngine();
      effectAudioRef.current.setAuraVolume(genkidamaSettings.auraVolume ?? 0.03);
      effectAudioRef.current.unlock();
    }
    try {
      await window.livefx.triggerEffect(effectId);
    } catch (error) {
      console.error(`[LiveFX] Could not trigger ${effectId}:`, error);
    }
  }

  async function simulateViewerJoin() {
    const names = [
      "CarlosM", "Valeria_23", "MateoGT", "SofiaReyes", "DiegoNica",
      "Camila_ok", "Andres99", "Lucia_V", "KevinP", "Fernanda_m",
      "Jafet_CR", "Mariana_sv", "Sebas_07", "AlejandraL", "Bryan_t"
    ];
    const colors = ["#7c3aed", "#ec4899", "#06b6d4", "#f59e0b", "#10b981", "#ef4444"];
    const base = names[Math.floor(Math.random() * names.length)];
    const suffix = Math.random() < 0.5 ? "" : String(Math.floor(10 + Math.random() * 89));
    const username = `${base}${suffix}`;
    const color = colors[Math.floor(Math.random() * colors.length)];
    const initial = username.slice(0, 1).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${color}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="60" font-weight="700">${initial}</text></svg>`;
    const avatarUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    await window.livefx.simulateEvent({ type: "viewer.joined", username, avatarUrl, at: Date.now() });
  }

  async function simulateComment() {
    const comments = [
      { username: "Valeria_23", comment: "¡Saludos desde Costa Rica! Qué buen stream", color: "#ec4899" },
      { username: "MateoGT", comment: "Pon el modo demonio por favor", color: "#7c3aed" },
      { username: "SofiaReyes", comment: "¡Vamos con todo hoy!", color: "#06b6d4" },
      { username: "DiegoNica", comment: "Me encanta ese efecto en vivo", color: "#f59e0b" }
    ];
    const pick = comments[Math.floor(Math.random() * comments.length)];
    const initial = pick.username.slice(0, 1).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${pick.color}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="60" font-weight="700">${initial}</text></svg>`;
    const avatarUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    await window.livefx.simulateEvent({ type: "comment.received", username: pick.username, comment: pick.comment, avatarUrl, at: Date.now() });
  }

  async function demoEvents() {
    const now = Date.now();
    await simulateViewerJoin();
    await simulateComment();
    await window.livefx.simulateEvent({ type: "likes.received", username: "Fulano", count: 25, at: now + 2 });
  }

  function eventText(event: LiveEvent): string {
    switch (event.type) {
      case "viewer.joined": return `${event.username} joined the LIVE`;
      case "comment.received": return `${event.username}: ${event.comment}`;
      case "likes.received": return `${event.username} sent ${event.count} likes`;
      case "gift.received": return `${event.username} sent ${event.giftName} ×${event.count}`;
      case "effect.triggered": return `Effect triggered: ${event.effectId}`;
      case "effect.stopped": return `Effect stopped: ${event.effectId} (${event.reason})`;
      case "gesture.heart.detected": return "Hand-heart gesture detected";
      case "system.message": return event.message;
    }
  }

  function updateHairCalibration(patch: Partial<SaiyanHairCalibration>) {
    const next = { ...hairCalibration, ...patch };
    setHairCalibration(next);
    void window.livefx.setHairCalibration(next).then(setHairCalibration).catch(() => undefined);
  }

  return <main className="dashboard">
    <header className="topbar">
      <div>
        <div className="eyebrow">LIVESTREAM EFFECTS STUDIO</div>
        <h1>LiveFX <span>Control Panel</span></h1>
      </div>
      <div className="topbar-pills">
        <span className={`status-pill ${sessionStatus === "running" ? "connected" : "disconnected"}`}>Session: {sessionStatus}</span>
        <span className={`status-pill ${status}`}>TikTok: {status}</span>
      </div>
    </header>

    <div className="studio-grid">
      <div className="studio-col">
        <section className="panel session-panel">
          <div className="section-heading">
            <div><div className="eyebrow">1 · SESSION &amp; CAMERA</div><h2>LiveFX session</h2><p>{sessionMessage}</p></div>
            <div className="actions session-actions-inline">
              <button className="primary" onClick={startSession} disabled={sessionStatus === "running"}>Start LiveFX</button>
              <button className="secondary" onClick={stopSession} disabled={sessionStatus === "stopped"}>Stop</button>
              <button className="danger" onClick={() => window.livefx.quitApplication()}>Quit</button>
            </div>
          </div>
          <div className="camera-controls-row">
            <div className="camera-source">
              <div className="camera-source-top">
                <div><strong>Camera source</strong><small>Mac webcam or iPhone Continuity Camera</small></div>
                <button className="tiny" onClick={refreshCameraList} disabled={cameraSwitching}>Refresh</button>
              </div>
              <div className="camera-source-row">
                <select aria-label="Camera source" value={selectedCameraDeviceId} onChange={event => void updateCameraDevice(event.currentTarget.value)} disabled={cameraSwitching}>
                  <option value="">System default camera</option>
                  {selectedCameraDeviceId && !cameraDevices.some(device => device.deviceId === selectedCameraDeviceId) && <option value={selectedCameraDeviceId}>Previously selected camera (not detected)</option>}
                  {cameraDevices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.source === "iphone-continuity" ? `iPhone · ${device.label}` : device.label}</option>)}
                </select>
                {cameraSwitching && <span className="camera-switching">Switching…</span>}
              </div>
            </div>
            <div className="camera-framing">
              <div className="camera-framing-heading"><div><strong>Camera zoom</strong><small>50% – 150% framing</small></div><span>{Math.round(cameraZoom * 100)}%</span></div>
              <input aria-label="Camera zoom" type="range" min="0.5" max="1.5" step="0.05" value={cameraZoom} onChange={event => updateCameraZoom(Number(event.currentTarget.value))} />
            </div>
          </div>
          <p className="camera-source-message">{cameraSourceMessage}</p>
        </section>

        <section className="panel connection">
          <div>
            <div className="eyebrow">2 · TIKTOK LIVE</div>
            <h2>TikTok LIVE connector</h2>
            <p>{statusMessage}</p>
          </div>
          <div className="actions tiktok-connect-controls">
            <input
              className="tiktok-username-input"
              type="text"
              aria-label="TikTok username"
              placeholder="@username"
              value={tiktokUsername}
              disabled={status === "connected" || status === "connecting"}
              onChange={event => {
                const value = event.currentTarget.value;
                setTiktokUsername(value);
                localStorage.setItem("livefx.tiktokUsername", value);
              }}
            />
            <button className="primary" onClick={connect} disabled={status === "connected" || status === "connecting" || sessionStatus !== "running" || !tiktokUsername.trim()}>Connect</button>
            <button className="secondary" onClick={disconnect} disabled={status === "disconnected"}>Disconnect</button>
          </div>
        </section>

        <section className="panel speech-panel">
          <div className="section-heading">
            <div><div className="eyebrow">3 · COMMENT AUDIO (TTS)</div><h2>Read LIVE comments aloud</h2></div>
            <span className={`speech-status ${speechSettings.enabled ? "enabled" : "disabled"}`}>{speechSettings.enabled ? "ENABLED" : "OFF"}</span>
          </div>
          <label className="speech-toggle">
            <input type="checkbox" checked={speechSettings.enabled} onChange={event => void updateSpeechSettings({ enabled: event.currentTarget.checked })} />
            <span><strong>Enable comment voice</strong><small>Reads incoming TikTok comments in the Output window (queue capped at 6).</small></span>
          </label>
          <div className="speech-options">
            <label className="speech-field"><span>Voice</span>
              <select value={speechSettings.voiceURI ?? ""} onChange={event => void updateSpeechSettings({ voiceURI: event.currentTarget.value || null })}>
                <option value="">Automatic · Dalia (Natural Spanish)</option>
                {speechVoices.map(voice => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}{voice.isDefault ? " · Default" : ""}</option>)}
              </select>
            </label>
            <label className="speech-field"><span>Speed <b>{speechSettings.rate.toFixed(2)}×</b></span>
              <input type="range" min="0.75" max="1.35" step="0.05" value={speechSettings.rate} onChange={event => void updateSpeechSettings({ rate: Number(event.currentTarget.value) })} disabled={!speechSettings.enabled} />
            </label>
            <label className="speech-field"><span>Volume <b>{Math.round(speechSettings.volume * 100)}%</b></span>
              <input type="range" min="0" max="1" step="0.05" value={speechSettings.volume} onChange={event => void updateSpeechSettings({ volume: Number(event.currentTarget.value) })} disabled={!speechSettings.enabled} />
            </label>
          </div>
          <div className="speech-footer"><p className="speech-message">{speechStatus}</p><button className="secondary" onClick={testCommentVoice} disabled={!speechSettings.enabled}>Test voice</button></div>
        </section>

        <section className="panel camera-detection-panel">
          <div className="section-heading">
            <div><div className="eyebrow">4 · AUTOMATIC DETECTIONS</div><h2>Voice, Facial &amp; Gesture triggers</h2></div>
            <span className={`speech-status ${(microphoneDetectionEnabled && microphoneDetectionState.active) || detectionSettings.facial || detectionSettings.gesture ? "enabled" : "disabled"}`}>
              {(microphoneDetectionEnabled && microphoneDetectionState.active) || detectionSettings.facial || detectionSettings.gesture ? "ACTIVE" : "OFF"}
            </span>
          </div>
          <div className="detection-three-col">
            <div className="detection-method-card">
              <div className="detection-method-header"><strong>Voice (Mic)</strong><span className={`speech-status ${microphoneDetectionEnabled && microphoneDetectionState.active ? "enabled" : "disabled"}`}>{microphoneDetectionEnabled && microphoneDetectionState.active ? "ON" : "OFF"}</span></div>
              <label className="speech-toggle"><input type="checkbox" checked={microphoneDetectionEnabled} onChange={event => void updateMicrophoneDetection(event.currentTarget.checked)} disabled={sessionStatus !== "running" && !microphoneDetectionEnabled} /><span><strong>Enable voice</strong><small>Clap detection</small></span></label>
              <div className="detection-subcategory">Plays for a few seconds</div>
              <div className="detection-rule-list">{detectionRules.filter(rule => rule.method === "voice").map(rule => <div key={rule.id}><strong>{rule.name}</strong><small>{rule.description} · {rule.durationMs ? `${(rule.durationMs / 1000).toFixed(1)}s` : "Indefinite · Victory stops"}</small></div>)}</div>
              <p className={`voice-command-message ${microphoneDetectionState.kind === "error" || microphoneDetectionState.kind === "unsupported" ? "error" : ""}`}>{lastAudioDetection !== "None yet" ? `Last: ${lastAudioDetection}` : microphoneDetectionState.message}</p>
            </div>
            <div className="detection-method-card">
              <div className="detection-method-header"><strong>Facial (Camera)</strong><span className={`speech-status ${detectionSettings.facial ? "enabled" : "disabled"}`}>{detectionSettings.facial ? "ON" : "OFF"}</span></div>
              <label className="speech-toggle"><input type="checkbox" checked={detectionSettings.facial} disabled={sessionStatus !== "running"} onChange={event => void updateCameraDetection("facial", event.currentTarget.checked)} /><span><strong>Enable facial</strong><small>Smile &amp; frown</small></span></label>
              <div className="detection-subcategory">Plays for a few seconds</div>
              <div className="detection-rule-list">{detectionRules.filter(rule => rule.method === "facial").map(rule => <div key={rule.id}><strong>{rule.name}</strong><small>{(rule.durationMs! / 1000).toFixed(1)}s</small></div>)}</div>
            </div>
            <div className="detection-method-card">
              <div className="detection-method-header"><strong>Gesture (Camera)</strong><span className={`speech-status ${detectionSettings.gesture ? "enabled" : "disabled"}`}>{detectionSettings.gesture ? "ON" : "OFF"}</span></div>
              <label className="speech-toggle"><input type="checkbox" checked={detectionSettings.gesture} disabled={sessionStatus !== "running"} onChange={event => void updateCameraDetection("gesture", event.currentTarget.checked)} /><span><strong>Enable gesture</strong><small>Arms crossed, hand over mouth, thumbs &amp; Victory stop</small></span></label>
              <div className="detection-subcategory">Plays indefinitely · Victory Sign stops</div>
              <div className="detection-rule-list">{detectionRules.filter(rule => rule.method === "gesture" && rule.category === "start-effects" && rule.durationMs === null).map(rule => <div key={rule.id}><strong>{rule.name}</strong><small>{rule.description}</small></div>)}</div>
              <div className="detection-subcategory">Start / Stop Temporary</div>
              <div className="detection-rule-list">{detectionRules.filter(rule => rule.method === "gesture" && (rule.durationMs !== null)).map(rule => <div key={rule.id}><strong>{rule.name}</strong><small>{rule.durationMs ? `${(rule.durationMs / 1000).toFixed(1)}s` : "Stops indefinite effects"}</small></div>)}</div>
            </div>
          </div>
          <p className="voice-command-message">{detectionSettingsMessage}</p>
        </section>
      </div>

      <div className="studio-col">
        <section className="panel">
          <div className="section-heading"><div><div className="eyebrow">LIVE ACTIVITY &amp; TESTING</div><h2>Event monitor</h2></div><button className="tiny" onClick={() => setEvents([])}>Clear</button></div>
          <div className="terminal">
            <div className="terminal-head"><span>● LIVEFX EVENT LOG</span><span>TIKTOK / LOCAL</span></div>
            {events.length === 0 ? <div className="empty">Waiting for events…<br/><small>Connect to TikTok LIVE or simulate an entry below.</small></div> : events.map((event, index) => <div className="log-line" key={`${event.at}-${index}`}><time>{new Date(event.at).toLocaleTimeString()}</time><span className={`tag ${event.type.split(".")[0]}`}>{event.type.split(".")[0].toUpperCase()}</span><span>{eventText(event)}</span></div>)}
          </div>
          <div className="sim-actions">
            <button className="primary" onClick={() => void simulateViewerJoin()}>Simulate viewer join</button>
            <button className="secondary" onClick={() => void simulateComment()}>Simulate comment (TTS)</button>
            <button className="secondary" onClick={() => void demoEvents()}>Simulate all</button>
          </div>
        </section>

        <section className="panel">
          <div className="section-heading"><div><div className="eyebrow">MANUAL TRIGGERS</div><h2>Effects library</h2></div><span className="count">{effects.length} effects</span></div>
          <div className="effect-grid">{effects.map(effect => (
            <div className="effect-button" key={effect.id} style={{ opacity: effect.enabled ? 1 : 0.55 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong>{effect.name}</strong>
                <label className="speech-toggle" style={{ margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={effect.enabled}
                    onChange={e => void window.livefx.setEffectEnabled(effect.id, e.currentTarget.checked)}
                  />
                  <span>{effect.enabled ? "ON" : "OFF"}</span>
                </label>
              </div>
              <small>{effect.description}</small>
              <button
                className="tiny"
                disabled={!effect.enabled}
                onClick={() => void triggerEffect(effect.id)}
              >
                Trigger ↗
              </button>
            </div>
          ))}</div>
          <div className="hair-calibration">
            <div className="hair-calibration-head">
              <div><strong>Super Saiyan Hair Calibration</strong><small>Adjust live on your webcam preview; saved automatically.</small></div>
              <button className="tiny" onClick={() => updateHairCalibration({ scale: 1.0, offsetX: 0, offsetY: 0, depth: 0, rotationDeg: 0 })}>Reset</button>
            </div>
            <div className="hair-calibration-grid">
              <label className="speech-field"><span>Scale <b>{Math.round(hairCalibration.scale * 100)}%</b></span>
                <input type="range" min="0.6" max="1.6" step="0.02" value={hairCalibration.scale} onChange={e => updateHairCalibration({ scale: Number(e.currentTarget.value) })} />
              </label>
              <label className="speech-field"><span>Vertical <b>{Math.round(hairCalibration.offsetY * 100)}%</b></span>
                <input type="range" min="-0.5" max="0.5" step="0.01" value={hairCalibration.offsetY} onChange={e => updateHairCalibration({ offsetY: Number(e.currentTarget.value) })} />
              </label>
              <label className="speech-field"><span>Horizontal <b>{Math.round(hairCalibration.offsetX * 100)}%</b></span>
                <input type="range" min="-0.5" max="0.5" step="0.01" value={hairCalibration.offsetX} onChange={e => updateHairCalibration({ offsetX: Number(e.currentTarget.value) })} />
              </label>
              <label className="speech-field"><span>Depth <b>{Math.round(hairCalibration.depth * 100)}%</b></span>
                <input type="range" min="-0.4" max="0.4" step="0.02" value={hairCalibration.depth} onChange={e => updateHairCalibration({ depth: Number(e.currentTarget.value) })} />
              </label>
              <label className="speech-field"><span>Rotation <b>{hairCalibration.rotationDeg.toFixed(0)}°</b></span>
                <input type="range" min="-30" max="30" step="1" value={hairCalibration.rotationDeg} onChange={e => updateHairCalibration({ rotationDeg: Number(e.currentTarget.value) })} />
              </label>
            </div>
          </div>
          <div className="hair-calibration">
            <div className="hair-calibration-head">
              <div><strong>Genkidama Settings</strong><small>Raise both hands in Super Saiyan mode to gather comment energy.</small></div>
              <button className="tiny" onClick={() => void window.livefx.chooseGenkidamaVideo().then(setGenkidamaSettings)}>Choose Attack Video…</button>
            </div>
            <div className="hair-calibration-grid">
              <label className="speech-field"><span>Required comments <b>{genkidamaSettings.requiredComments}</b></span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={genkidamaSettings.requiredComments}
                  onChange={e => {
                    const value = Math.max(1, Math.min(1000, Math.round(Number(e.currentTarget.value) || 1)));
                    const next = { ...genkidamaSettings, requiredComments: value };
                    setGenkidamaSettings(next);
                    void window.livefx.setGenkidamaSettings(next).then(setGenkidamaSettings);
                  }}
                />
              </label>
              <div className="speech-field">
                <span>Attack video</span>
                <small>{genkidamaSettings.attackVideoPath ? genkidamaSettings.attackVideoPath.split("/").pop() : "Default: goku.mp4 (bundled)"}</small>
              </div>
              <label className="speech-field"><span>Genkidama text</span>
                <input
                  type="text"
                  maxLength={60}
                  value={genkidamaSettings.collectingLabel ?? "Coleccionando energia"}
                  onChange={e => {
                    const next = { ...genkidamaSettings, collectingLabel: e.currentTarget.value };
                    setGenkidamaSettings(next);
                    void window.livefx.setGenkidamaSettings(next);
                  }}
                />
              </label>
              <label className="speech-field"><span>Aura sound <b>{Math.round((genkidamaSettings.auraVolume ?? 0.03) * 100)}%</b></span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={genkidamaSettings.auraVolume ?? 0.03}
                  onChange={e => {
                    const auraVolume = Number(e.currentTarget.value);
                    const next = { ...genkidamaSettings, auraVolume };
                    setGenkidamaSettings(next);
                    effectAudioRef.current?.setAuraVolume(auraVolume);
                    void window.livefx.setGenkidamaSettings(next).then(setGenkidamaSettings);
                  }}
                />
              </label>
              <label className="speech-field"><span>Genkidama sound <b>{Math.round((genkidamaSettings.genkidamaVolume ?? 0.06) * 100)}%</b></span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={genkidamaSettings.genkidamaVolume ?? 0.06}
                  onChange={e => {
                    const genkidamaVolume = Number(e.currentTarget.value);
                    const next = { ...genkidamaSettings, genkidamaVolume };
                    setGenkidamaSettings(next);
                    void window.livefx.setGenkidamaSettings(next).then(setGenkidamaSettings);
                  }}
                />
              </label>
              <div className="speech-field">
                <span>Comment energy test</span>
                <button
                  className={genkidamaTestStreamActive ? "primary" : "secondary"}
                  onClick={() => setGenkidamaTestStreamActive(prev => !prev)}
                >
                  {genkidamaTestStreamActive
                    ? genkidamaState === "COLLECTING_ENERGY"
                      ? "Stop Comment Stream"
                      : "Waiting for Energy Ball… (Cancel)"
                    : "Test Genkidama Comments"}
                </button>
              </div>
              <div className="speech-field">
                <span>Goal &amp; sound test</span>
                <button
                  className="secondary"
                  disabled={genkidamaState !== "COLLECTING_ENERGY"}
                  onClick={() => {
                    for (let i = 0; i < genkidamaSettings.requiredComments; i += 1) {
                      void simulateComment();
                    }
                  }}
                >
                  {genkidamaState === "COLLECTING_ENERGY" ? "Fill Genkidama Now" : "Raise arms to test goal"}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
    <footer>LiveFX v0.22.1 · Independent voice, facial, and gesture detection · TikTok LIVE connector ready</footer>
  </main>;
}
createRoot(document.getElementById("root")!).render(<ControlPanel />);