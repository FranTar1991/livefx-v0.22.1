import { contextBridge, ipcRenderer } from "electron";
import type { CameraDeviceInfo, DetectionRuleId, DetectionSettings, DetectionRuleSummary, EffectDefinition, EffectId, GenkidamaSettings, GenkidamaState, LiveEvent, SaiyanHairCalibration, SpeechSettings, SpeechVoiceInfo, MicrophoneDetectionState, AudioDetectionRecognized } from "../shared/contracts";

const api = {
  startSession: () => ipcRenderer.invoke("session:start"),
  stopSession: () => ipcRenderer.invoke("session:stop"),
  getSessionStatus: () => ipcRenderer.invoke("session:status"),
  quitApplication: () => ipcRenderer.invoke("app:quit"),
  connectTikTok: (username?: string) => ipcRenderer.invoke("tiktok:connect", username),
  disconnectTikTok: () => ipcRenderer.invoke("tiktok:disconnect"),
  getTikTokStatus: () => ipcRenderer.invoke("tiktok:status"),
  listEffects: () => ipcRenderer.invoke("effects:list"),
  setEffectEnabled: (id: EffectId, enabled: boolean) => ipcRenderer.invoke("effects:set-enabled", id, enabled),
  onEffectsChanged: (callback: (effects: EffectDefinition[]) => void) => {
    const listener = (_: Electron.IpcRendererEvent, effects: EffectDefinition[]) => callback(effects);
    ipcRenderer.on("effects:changed", listener);
    return () => ipcRenderer.removeListener("effects:changed", listener);
  },
  triggerEffect: (id: EffectId) => ipcRenderer.invoke("effects:trigger", id),
  notifyHeartGesture: () => ipcRenderer.invoke("gesture:heart-detected"),
  notifyDetection: (ruleId: DetectionRuleId, confidence: number, sourceEventId: string) => ipcRenderer.invoke("detection:notify", ruleId, confidence, sourceEventId),
  getDetectionSettings: () => ipcRenderer.invoke("detection:settings:get"),
  setDetectionEnabled: (method: "facial" | "gesture", enabled: boolean) => ipcRenderer.invoke("detection:settings:set", method, enabled),
  onDetectionSettingsChanged: (callback: (settings: DetectionSettings) => void) => {
    const listener = (_: Electron.IpcRendererEvent, settings: DetectionSettings) => callback(settings);
    ipcRenderer.on("detection:settings-changed", listener);
    return () => ipcRenderer.removeListener("detection:settings-changed", listener);
  },
  listDetectionRules: () => ipcRenderer.invoke("detection:rules:list") as Promise<DetectionRuleSummary[]>,
  getCameraZoom: () => ipcRenderer.invoke("camera:zoom:get"),
  setCameraZoom: (zoom: number) => ipcRenderer.invoke("camera:zoom:set", zoom),
  onCameraZoomChanged: (callback: (zoom: number) => void) => {
    const listener = (_: Electron.IpcRendererEvent, zoom: number) => callback(zoom);
    ipcRenderer.on("camera:zoom-changed", listener);
    return () => ipcRenderer.removeListener("camera:zoom-changed", listener);
  },
  getCameraDevices: () => ipcRenderer.invoke("camera:devices:get"),
  publishCameraDevices: (devices: CameraDeviceInfo[]) => ipcRenderer.invoke("camera:devices:publish", devices),
  refreshCameraDevices: () => ipcRenderer.invoke("camera:devices:refresh"),
  getCameraDevice: () => ipcRenderer.invoke("camera:device:get"),
  setCameraDevice: (deviceId: string | null) => ipcRenderer.invoke("camera:device:set", deviceId),
  getSpeechSettings: () => ipcRenderer.invoke("speech:settings:get"),
  setSpeechSettings: (settings: SpeechSettings) => ipcRenderer.invoke("speech:settings:set", settings),
  onSpeechSettingsChanged: (callback: (settings: SpeechSettings) => void) => {
    const listener = (_: Electron.IpcRendererEvent, settings: SpeechSettings) => callback(settings);
    ipcRenderer.on("speech:settings-changed", listener);
    return () => ipcRenderer.removeListener("speech:settings-changed", listener);
  },
  getSpeechVoices: () => ipcRenderer.invoke("speech:voices:get"),
  publishSpeechVoices: (voices: SpeechVoiceInfo[]) => ipcRenderer.invoke("speech:voices:publish", voices),
  onSpeechVoicesChanged: (callback: (voices: SpeechVoiceInfo[]) => void) => {
    const listener = (_: Electron.IpcRendererEvent, voices: SpeechVoiceInfo[]) => callback(voices);
    ipcRenderer.on("speech:voices-changed", listener);
    return () => ipcRenderer.removeListener("speech:voices-changed", listener);
  },
  getSpeechStatus: () => ipcRenderer.invoke("speech:status:get"),
  publishSpeechStatus: (message: string) => ipcRenderer.invoke("speech:status:publish", message),
  onSpeechStatusChanged: (callback: (message: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, message: string) => callback(message);
    ipcRenderer.on("speech:status-changed", listener);
    return () => ipcRenderer.removeListener("speech:status-changed", listener);
  },
  getHairCalibration: () => ipcRenderer.invoke("hair:calibration:get"),
  setHairCalibration: (calibration: SaiyanHairCalibration) => ipcRenderer.invoke("hair:calibration:set", calibration),
  onHairCalibrationChanged: (callback: (calibration: SaiyanHairCalibration) => void) => {
    const listener = (_: Electron.IpcRendererEvent, calibration: SaiyanHairCalibration) => callback(calibration);
    ipcRenderer.on("hair:calibration-changed", listener);
    return () => ipcRenderer.removeListener("hair:calibration-changed", listener);
  },
  getGenkidamaSettings: () => ipcRenderer.invoke("genkidama:settings:get"),
  setGenkidamaSettings: (settings: GenkidamaSettings) => ipcRenderer.invoke("genkidama:settings:set", settings),
  chooseGenkidamaVideo: () => ipcRenderer.invoke("genkidama:video:choose"),
  onGenkidamaSettingsChanged: (callback: (settings: GenkidamaSettings) => void) => {
    const listener = (_: Electron.IpcRendererEvent, settings: GenkidamaSettings) => callback(settings);
    ipcRenderer.on("genkidama:settings-changed", listener);
    return () => ipcRenderer.removeListener("genkidama:settings-changed", listener);
  },
  publishGenkidamaState: (state: GenkidamaState) => ipcRenderer.invoke("genkidama:state:publish", state),
  onGenkidamaStateChanged: (callback: (state: GenkidamaState) => void) => {
    const listener = (_: Electron.IpcRendererEvent, state: GenkidamaState) => callback(state);
    ipcRenderer.on("genkidama:state-changed", listener);
    return () => ipcRenderer.removeListener("genkidama:state-changed", listener);
  },
  setSaiyanAudioSuppressed: (suppressed: boolean) => ipcRenderer.invoke("saiyan:audio:suppressed", suppressed),
  onSaiyanAudioSuppressed: (callback: (suppressed: boolean) => void) => {
    const listener = (_: Electron.IpcRendererEvent, suppressed: boolean) => callback(suppressed);
    ipcRenderer.on("saiyan:audio-suppressed", listener);
    return () => ipcRenderer.removeListener("saiyan:audio-suppressed", listener);
  },
  publishEyesClosed: (closed: boolean) => ipcRenderer.invoke("facial:eyes-closed", closed),
  resetBackground: () => ipcRenderer.invoke("background:reset"),
  testSpeech: () => ipcRenderer.invoke("speech:test"),
  synthesizeSpeech: (text: string, voiceURI: string | null, rate: number) => ipcRenderer.invoke("speech:synthesize", text, voiceURI, rate),
  startMicrophoneDetection: () => ipcRenderer.invoke("microphone-detection:start"),
  stopMicrophoneDetection: () => ipcRenderer.invoke("microphone-detection:stop"),
  onMicrophoneDetectionStateChanged: (callback: (state: MicrophoneDetectionState) => void) => {
    const listener = (_: Electron.IpcRendererEvent, state: MicrophoneDetectionState) => callback(state);
    ipcRenderer.on("microphone-detection:state", listener);
    return () => ipcRenderer.removeListener("microphone-detection:state", listener);
  },
  onAudioDetectionRecognized: (callback: (event: AudioDetectionRecognized) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: AudioDetectionRecognized) => callback(event);
    ipcRenderer.on("audio-detection:recognized", listener);
    return () => ipcRenderer.removeListener("audio-detection:recognized", listener);
  },
  onSpeechTest: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("speech:test", listener);
    return () => ipcRenderer.removeListener("speech:test", listener);
  },
  onCameraDevicesChanged: (callback: (devices: CameraDeviceInfo[]) => void) => {
    const listener = (_: Electron.IpcRendererEvent, devices: CameraDeviceInfo[]) => callback(devices);
    ipcRenderer.on("camera:devices-changed", listener);
    return () => ipcRenderer.removeListener("camera:devices-changed", listener);
  },
  onCameraDevicesRefresh: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("camera:devices-refresh", listener);
    return () => ipcRenderer.removeListener("camera:devices-refresh", listener);
  },
  onCameraDeviceChanged: (callback: (deviceId: string | null) => void) => {
    const listener = (_: Electron.IpcRendererEvent, deviceId: string | null) => callback(deviceId);
    ipcRenderer.on("camera:device-changed", listener);
    return () => ipcRenderer.removeListener("camera:device-changed", listener);
  },
  simulateEvent: (event: LiveEvent) => ipcRenderer.invoke("events:simulate", event),
  onLiveEvent: (callback: (event: LiveEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: LiveEvent) => callback(event);
    ipcRenderer.on("live:event", listener);
    return () => ipcRenderer.removeListener("live:event", listener);
  }
};

contextBridge.exposeInMainWorld("livefx", api);