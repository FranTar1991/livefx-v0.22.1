export type EffectId =
  | "applause" | "party" | "crickets"
  | "horror" | "fire" | "ice" | "dramatic-silence" | "demon-transformation"
  | "super-saiyan" | "sad" | "happy" | "thumbs-up" | "thumbs-down";

export type EffectVisual =
  | "applause" | "party" | "crickets" | "horror" | "fire" | "ice"
  | "dramatic-silence" | "demon" | "super-saiyan" | "sad" | "happy" | "thumbs-up" | "thumbs-down";
export type EffectAudioCue =
  | "clap" | "party" | "crickets" | "horror" | "fire" | "ice"
  | "suspense" | "demon" | "heart" | "super-saiyan" | "sad" | "happy" | "thumbs-up" | "thumbs-down";

export type TikTokStatus = "disconnected" | "connecting" | "connected" | "error";
export type DetectionMethod = "voice" | "facial" | "gesture";
export type DetectionCategory = "plays-indefinitely" | "plays-for-a-few-seconds" | "start-effects" | "stop-effects";
export type DetectionTriggerKind = "audio-pattern" | "facial-expression" | "hand-gesture";
export type DetectionRuleId =
  | "voice.hand-clap" | "voice.sustained-yell"
  | "facial.sad-expression" | "facial.happy-expression"
  | "gesture.arms-crossed" | "gesture.hand-over-mouth" | "gesture.thumbs-up" | "gesture.thumbs-down" | "gesture.stop-indefinite-effects";
export type DetectionAction = "stop-all-indefinite-effects";

export interface DetectionSettings {
  voice: boolean;
  facial: boolean;
  gesture: boolean;
}

export interface DetectionRuleSummary {
  id: DetectionRuleId;
  method: DetectionMethod;
  category: DetectionCategory;
  name: string;
  description: string;
  triggerKind: DetectionTriggerKind;
  effectId?: EffectId;
  action?: DetectionAction;
  durationMs: number | null;
  cooldownMs: number;
  stabilityMs?: number;
}

export interface AudioInputFeatures {
  at: number;
  rms: number;
  peak: number;
  zeroCrossingRate: number;
}

export type LiveEvent =
  | { type: "viewer.joined"; username: string; avatarUrl?: string; at: number }
  | { type: "comment.received"; username: string; comment: string; avatarUrl?: string; at: number }
  | { type: "likes.received"; username: string; count: number; at: number }
  | { type: "gift.received"; username: string; giftName: string; count: number; avatarUrl?: string; at: number }
  | { type: "effect.triggered"; effectId: EffectId; triggerId: string; durationMs: number | null; ruleId?: DetectionRuleId; at: number }
  | { type: "effect.stopped"; effectId: EffectId; triggerId: string; reason: string; at: number }
  | { type: "background.reset"; at: number }
  | { type: "gesture.heart.detected"; at: number }
  | { type: "system.message"; message: string; at: number };

export interface SpeechSettings {
  enabled: boolean;
  voiceURI: string | null;
  rate: number;
  volume: number;
}

export interface SpeechVoiceInfo {
  voiceURI: string;
  name: string;
  lang: string;
  isDefault: boolean;
}

export interface SaiyanHairCalibration {
  scale: number;
  offsetX: number;
  offsetY: number;
  depth: number;
  rotationDeg: number;
}

export type GenkidamaState = "IDLE" | "COLLECTING_ENERGY" | "READY_TO_THROW" | "ATTACK_RELEASED";

export interface GenkidamaSettings {
  requiredComments: number;
  attackVideoPath: string | null;
  auraVolume?: number;
  genkidamaVolume?: number;
  collectingLabel?: string;
}

export interface EffectAttachment {
  anchor: "headTop" | "leftEye" | "rightEye" | "leftHorn" | "rightHorn" | "mouth";
  asset?: string;
  scale?: number;
  offsetY?: number;
}

export interface EffectVoiceProfile {
  pitchSemitones?: number;
  distortion?: number;
  reverb?: number;
  presetId?: string;
}

export interface EffectDefinition {
  id: EffectId;
  name: string;
  triggerPhrase: string;
  description: string;
  enabled: boolean;
  /** null means the effect remains active until explicitly stopped. */
  durationMs: number | null;
  visual: EffectVisual;
  /** Required non-silent cue. Every effect must implement its own cue in EffectAudioEngine. */
  audioCue: EffectAudioCue;
  overlayTitle: string;
  /** Optional tracking requirements so Output enables only needed models. */
  tracking?: { face?: boolean; hands?: boolean; segmentation?: boolean };
  /** Optional background media or procedural scene. */
  background?: { type: "image" | "video" | "procedural"; src?: string; loop?: boolean };
  /** Optional body/face-anchored image/SVG attachments. */
  attachments?: EffectAttachment[];
  /** Optional voice-changer preset for future live voice processing. */
  voiceProfile?: EffectVoiceProfile;
}

export type SessionStatus = "stopped" | "running";
export type MicrophoneDetectionStateKind = "off" | "starting" | "listening" | "unsupported" | "error";
export interface MicrophoneDetectionState {
  kind: MicrophoneDetectionStateKind;
  active: boolean;
  message: string;
}
export interface AudioDetectionRecognized {
  ruleId: DetectionRuleId;
  effectId: EffectId;
  effectName: string;
  triggerLabel: string;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
  source: "iphone-continuity" | "camera";
}

export interface LiveFXApi {
  startSession(): Promise<{ status: SessionStatus; message: string }>;
  stopSession(): Promise<{ status: SessionStatus; message: string }>;
  getSessionStatus(): Promise<{ status: SessionStatus; message: string }>;
  quitApplication(): Promise<void>;
  connectTikTok(username?: string): Promise<{ status: TikTokStatus; message?: string }>;
  disconnectTikTok(): Promise<{ status: TikTokStatus; message?: string }>;
  getTikTokStatus(): Promise<{ status: TikTokStatus; message?: string }>;
  listEffects(): Promise<EffectDefinition[]>;
  setEffectEnabled(id: EffectId, enabled: boolean): Promise<EffectDefinition[]>;
  onEffectsChanged(callback: (effects: EffectDefinition[]) => void): () => void;
  triggerEffect(id: EffectId): Promise<{ ok: boolean; triggerId?: string }>;
  notifyHeartGesture(): Promise<{ ok: boolean }>;
  notifyDetection(ruleId: DetectionRuleId, confidence: number, sourceEventId: string): Promise<{ ok: boolean; triggered: boolean }>;
  getDetectionSettings(): Promise<DetectionSettings>;
  setDetectionEnabled(method: "facial" | "gesture", enabled: boolean): Promise<DetectionSettings>;
  onDetectionSettingsChanged(callback: (settings: DetectionSettings) => void): () => void;
  listDetectionRules(): Promise<DetectionRuleSummary[]>;
  getCameraZoom(): Promise<number>;
  setCameraZoom(zoom: number): Promise<{ zoom: number }>;
  onCameraZoomChanged(callback: (zoom: number) => void): () => void;
  getCameraDevices(): Promise<CameraDeviceInfo[]>;
  publishCameraDevices(devices: CameraDeviceInfo[]): Promise<{ ok: boolean }>;
  refreshCameraDevices(): Promise<{ ok: boolean }>;
  getCameraDevice(): Promise<string | null>;
  getSpeechSettings(): Promise<SpeechSettings>;
  setSpeechSettings(settings: SpeechSettings): Promise<SpeechSettings>;
  onSpeechSettingsChanged(callback: (settings: SpeechSettings) => void): () => void;
  getSpeechVoices(): Promise<SpeechVoiceInfo[]>;
  publishSpeechVoices(voices: SpeechVoiceInfo[]): Promise<{ ok: boolean }>;
  onSpeechVoicesChanged(callback: (voices: SpeechVoiceInfo[]) => void): () => void;
  getSpeechStatus(): Promise<string>;
  publishSpeechStatus(message: string): Promise<{ ok: boolean }>;
  onSpeechStatusChanged(callback: (message: string) => void): () => void;
  getHairCalibration(): Promise<SaiyanHairCalibration>;
  setHairCalibration(calibration: SaiyanHairCalibration): Promise<SaiyanHairCalibration>;
  onHairCalibrationChanged(callback: (calibration: SaiyanHairCalibration) => void): () => void;
  getGenkidamaSettings(): Promise<GenkidamaSettings>;
  setGenkidamaSettings(settings: GenkidamaSettings): Promise<GenkidamaSettings>;
  chooseGenkidamaVideo(): Promise<GenkidamaSettings>;
  onGenkidamaSettingsChanged(callback: (settings: GenkidamaSettings) => void): () => void;
  publishGenkidamaState(state: GenkidamaState): Promise<{ ok: boolean }>;
  onGenkidamaStateChanged(callback: (state: GenkidamaState) => void): () => void;
  setSaiyanAudioSuppressed(suppressed: boolean): Promise<{ ok: boolean }>;
  onSaiyanAudioSuppressed(callback: (suppressed: boolean) => void): () => void;
  publishEyesClosed(closed: boolean): Promise<{ ok: boolean }>;
  resetBackground(): Promise<{ ok: boolean }>;
  testSpeech(): Promise<{ ok: boolean }>;
  synthesizeSpeech(text: string, voiceURI: string | null, rate: number): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }>;
  startMicrophoneDetection(): Promise<{ ok: boolean; message: string }>;
  stopMicrophoneDetection(): Promise<{ ok: boolean }>;
  onMicrophoneDetectionStateChanged(callback: (state: MicrophoneDetectionState) => void): () => void;
  onAudioDetectionRecognized(callback: (event: AudioDetectionRecognized) => void): () => void;
  onSpeechTest(callback: () => void): () => void;
  setCameraDevice(deviceId: string | null): Promise<{ deviceId: string | null }>;
  onCameraDevicesChanged(callback: (devices: CameraDeviceInfo[]) => void): () => void;
  onCameraDevicesRefresh(callback: () => void): () => void;
  onCameraDeviceChanged(callback: (deviceId: string | null) => void): () => void;
  simulateEvent(event: LiveEvent): Promise<{ ok: boolean }>;
  onLiveEvent(callback: (event: LiveEvent) => void): () => void;
}

declare global { interface Window { livefx: LiveFXApi } }
