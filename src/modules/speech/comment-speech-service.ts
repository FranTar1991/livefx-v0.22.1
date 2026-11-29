import type { SpeechSettings, SpeechVoiceInfo } from "../../shared/contracts";

const MAX_QUEUE_LENGTH = 6;
const MAX_COMMENT_LENGTH = 240;
const DEDUPE_WINDOW_MS = 12_000;

const NEURAL_VOICES: SpeechVoiceInfo[] = [
  { voiceURI: "neural:es-MX-DaliaNeural", name: "Dalia (Natural)", lang: "es-MX", isDefault: true },
  { voiceURI: "neural:es-MX-JorgeNeural", name: "Jorge (Natural)", lang: "es-MX", isDefault: false },
  { voiceURI: "neural:es-US-PalomaNeural", name: "Paloma (Natural)", lang: "es-US", isDefault: false },
  { voiceURI: "neural:es-US-AlonsoNeural", name: "Alonso (Natural)", lang: "es-US", isDefault: false },
  { voiceURI: "neural:es-CO-SalomeNeural", name: "Salomé (Natural)", lang: "es-CO", isDefault: false },
  { voiceURI: "neural:es-ES-ElviraNeural", name: "Elvira (Natural)", lang: "es-ES", isDefault: false },
  { voiceURI: "neural:en-US-AriaNeural", name: "Aria (Natural)", lang: "en-US", isDefault: false },
  { voiceURI: "neural:en-US-GuyNeural", name: "Guy (Natural)", lang: "en-US", isDefault: false }
];

/**
 * Output-window speech adapter. Keeps TTS isolated from TikTok and React so
 * any connector that publishes comment.received events can use the same path.
 */
export class CommentSpeechService {
  private readonly synthesis: SpeechSynthesis | null;
  private readonly queue: string[] = [];
  private readonly recentComments = new Map<string, number>();
  private settings: SpeechSettings = {
    enabled: false,
    voiceURI: null,
    rate: 1,
    volume: 1
  };
  private disposed = false;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private isSpeaking = false;
  private playbackToken = 0;
  private lastVoiceSignature = "";

  private readonly handleVoicesChanged = () => this.publishVoices();

  constructor(
    private readonly onVoices: (voices: SpeechVoiceInfo[]) => void,
    private readonly onStatus: (message: string) => void = () => undefined
  ) {
    this.synthesis = "speechSynthesis" in window ? window.speechSynthesis : null;
    if (this.synthesis) {
      this.synthesis.addEventListener("voiceschanged", this.handleVoicesChanged);
    }
    this.publishVoices();
  }

  setSettings(settings: SpeechSettings): void {
    this.settings = {
      enabled: Boolean(settings.enabled),
      voiceURI: typeof settings.voiceURI === "string" && settings.voiceURI.length <= 512 ? settings.voiceURI : null,
      rate: this.clamp(settings.rate, 0.75, 1.35, 1),
      volume: this.clamp(settings.volume, 0, 1, 1)
    };

    if (!this.settings.enabled) {
      this.stopPlayback();
      this.onStatus("Comment voice is off.");
      return;
    }

    this.onStatus("Comment voice is ready (Natural Neural TTS).");
    this.speakNext();
  }

  enqueueComment(username: string, comment: string, at: number): void {
    if (this.disposed || !this.settings.enabled) return;

    const cleanComment = this.cleanText(comment).slice(0, MAX_COMMENT_LENGTH).trim();
    if (!cleanComment || !/[\p{L}\p{N}]/u.test(cleanComment)) return;

    const cleanUsername = this.cleanText(username).slice(0, 32).trim();
    const text = cleanUsername ? `${cleanUsername}: ${cleanComment}` : cleanComment;
    const dedupeKey = `${cleanUsername.toLocaleLowerCase()}|${cleanComment.toLocaleLowerCase()}`;
    const timestamp = Number.isFinite(at) ? at : Date.now();
    this.pruneRecent(timestamp);
    const previousAt = this.recentComments.get(dedupeKey);
    if (previousAt !== undefined && timestamp - previousAt < DEDUPE_WINDOW_MS) return;
    this.recentComments.set(dedupeKey, timestamp);
    while (this.recentComments.size > 256) {
      const oldestKey = this.recentComments.keys().next().value;
      if (oldestKey === undefined) break;
      this.recentComments.delete(oldestKey);
    }

    if (this.queue.length >= MAX_QUEUE_LENGTH) {
      this.queue.shift();
      this.onStatus("Comment voice queue is full; the oldest queued comment was skipped.");
    }
    this.queue.push(text);
    this.speakNext();
  }

  speakPreview(): void {
    if (this.disposed || !this.settings.enabled) return;
    if (this.queue.length >= MAX_QUEUE_LENGTH) this.queue.shift();
    this.queue.unshift("Hola, esta es una prueba de voz de LiveFX.");
    this.speakNext();
  }

  speakSystemPrompt(text: string): void {
    if (this.disposed || !text.trim()) return;
    this.stopPlayback();
    void this.speakText(text, false);
  }

  stopPlayback(): void {
    this.playbackToken += 1;
    this.queue.length = 0;
    this.isSpeaking = false;
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio.src = "";
      this.activeAudio = null;
    }
    this.synthesis?.cancel();
    this.activeUtterance = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopPlayback();
    this.synthesis?.removeEventListener("voiceschanged", this.handleVoicesChanged);
    this.recentComments.clear();
  }

  private speakNext(): void {
    if (this.disposed || !this.settings.enabled || this.isSpeaking || this.queue.length === 0) return;
    const text = this.queue.shift();
    if (!text) return;
    void this.speakText(text, true);
  }

  private async speakText(text: string, fromQueue = false): Promise<void> {
    if (this.disposed || (!this.settings.enabled && fromQueue)) return;

    const useNeural = !this.settings.voiceURI || this.settings.voiceURI.startsWith("neural:");
    const token = ++this.playbackToken;
    this.isSpeaking = true;

    if (useNeural && window.livefx?.synthesizeSpeech) {
      this.onStatus("Generating natural voice…");
      try {
        const res = await window.livefx.synthesizeSpeech(text, this.settings.voiceURI, this.settings.rate);
        if (this.disposed || token !== this.playbackToken || !this.settings.enabled) {
          this.isSpeaking = false;
          return;
        }
        if (res.ok && res.audioBase64) {
          const audio = new Audio(`data:${res.mimeType || "audio/mpeg"};base64,${res.audioBase64}`);
          audio.volume = this.settings.volume;
          this.activeAudio = audio;
          this.onStatus("Speaking a LIVE comment…");
          audio.onended = () => {
            if (token !== this.playbackToken) return;
            this.activeAudio = null;
            this.isSpeaking = false;
            this.onStatus(this.settings.enabled ? "Comment voice is ready." : "Comment voice is off.");
            this.speakNext();
          };
          audio.onerror = () => {
            if (token !== this.playbackToken) return;
            this.activeAudio = null;
            this.isSpeaking = false;
            this.onStatus("Neural audio playback failed; falling back.");
            this.speakNext();
          };
          await audio.play();
          return;
        }
      } catch {
        if (this.disposed || token !== this.playbackToken) {
          this.isSpeaking = false;
          return;
        }
      }
    }

    this.speakWithWebSpeech(text, token);
  }

  private speakWithWebSpeech(text: string, token: number): void {
    if (!this.synthesis || typeof SpeechSynthesisUtterance === "undefined") {
      this.isSpeaking = false;
      this.onStatus("Speech synthesis is unavailable.");
      this.speakNext();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = this.settings.rate;
    utterance.volume = this.settings.volume;
    utterance.pitch = 1;

    const voices = this.synthesis.getVoices();
    const selectedVoice = this.settings.voiceURI && !this.settings.voiceURI.startsWith("neural:")
      ? voices.find(voice => voice.voiceURI === this.settings.voiceURI)
      : voices.find(voice => voice.lang.toLowerCase().startsWith("es")) ?? voices.find(voice => voice.default);
    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.onstart = () => this.onStatus("Speaking (system fallback)…");
    utterance.onend = () => {
      if (this.activeUtterance !== utterance || token !== this.playbackToken) return;
      this.activeUtterance = null;
      this.isSpeaking = false;
      this.onStatus(this.settings.enabled ? "Comment voice is ready." : "Comment voice is off.");
      this.speakNext();
    };
    utterance.onerror = event => {
      if (this.activeUtterance !== utterance || token !== this.playbackToken) return;
      this.activeUtterance = null;
      this.isSpeaking = false;
      this.onStatus(`Speech playback error: ${event.error || "unknown error"}.`);
      this.speakNext();
    };

    this.activeUtterance = utterance;
    try {
      this.synthesis?.speak(utterance);
    } catch (error) {
      this.activeUtterance = null;
      this.isSpeaking = false;
      this.onStatus(error instanceof Error ? `Speech unavailable: ${error.message}` : "Speech is unavailable.");
      this.speakNext();
    }
  }

  private publishVoices(): void {
    if (this.disposed) return;
    const systemVoices = this.synthesis
      ? this.synthesis.getVoices().map(voice => ({
          voiceURI: voice.voiceURI,
          name: `${voice.name} (System)`,
          lang: voice.lang,
          isDefault: false
        }))
      : [];
    const voices = [...NEURAL_VOICES, ...systemVoices];
    const signature = voices.map(voice => `${voice.voiceURI}|${voice.lang}`).join(";");
    if (signature === this.lastVoiceSignature) return;
    this.lastVoiceSignature = signature;
    this.onVoices(voices);
  }

  private cleanText(value: string): string {
    return String(value ?? "")
      .replace(/https?:\/\/\S+/gi, " enlace ")
      .replace(/<[^>]*>/g, " ")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private pruneRecent(now: number): void {
    for (const [key, timestamp] of this.recentComments) {
      if (now - timestamp > DEDUPE_WINDOW_MS) this.recentComments.delete(key);
    }
  }

  private clamp(value: number, minimum: number, maximum: number, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value)
      ? Math.max(minimum, Math.min(maximum, value))
      : fallback;
  }
}
