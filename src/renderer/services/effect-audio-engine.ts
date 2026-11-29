import type { EffectAudioCue } from "../../shared/contracts";

const SAIYAN_SCREAM_SFX_URL = new URL("../../effects/super-saiyan/assets/saiyan-scream-sfx.mp3", import.meta.url).href;
const SAIYAN_AURA_LOOP_URL = new URL("../../effects/super-saiyan/assets/saiyan-aura-loop.mp3", import.meta.url).href;
const AURA_LOOP_GAIN = 0.03;

function findLoopBounds(buffer: AudioBuffer): { loopStart: number; loopEnd: number } {
  const sampleRate = buffer.sampleRate;
  const channel = buffer.getChannelData(0);
  const threshold = 0.004;
  let first = 0;
  let last = channel.length - 1;
  while (first < last && Math.abs(channel[first]) < threshold) first += 1;
  while (last > first && Math.abs(channel[last]) < threshold) last -= 1;
  const startSec = Math.min(buffer.duration * 0.25, first / sampleRate + 0.02);
  const endSec = Math.max(startSec + 0.5, last / sampleRate - 0.02);
  return { loopStart: startSec, loopEnd: Math.min(buffer.duration, endSec) };
}

/**
 * Audio engine: plays the scream transformation SFX and a gapless, low-volume
 * Web Audio aura loop from the beginning only when triggered by the scream.
 */
export class EffectAudioEngine {
  private context: AudioContext | null = null;
  private saiyanScreamAudio: HTMLAudioElement | null = null;
  private auraBuffer: AudioBuffer | null = null;
  private auraBufferLoading: Promise<AudioBuffer | null> | null = null;
  private auraSource: AudioBufferSourceNode | null = null;
  private auraGain: GainNode | null = null;
  private auraVolume = AURA_LOOP_GAIN;
  private saiyanAuraActive = false;
  private saiyanAuraPaused = false;

  setAuraVolume(volume: number): void {
    this.auraVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : AURA_LOOP_GAIN));
    if (this.auraGain && this.context && this.context.state === "running") {
      this.auraGain.gain.setValueAtTime(this.auraVolume, this.context.currentTime);
    }
  }

  unlock(): void {
    const ctx = this.getContext();
    if (ctx?.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  }

  play(cue: EffectAudioCue, options?: { playMusic?: boolean }): void {
    if (cue !== "super-saiyan" || options?.playMusic !== true) return;
    try {
      if (!this.saiyanScreamAudio) {
        this.saiyanScreamAudio = new Audio(SAIYAN_SCREAM_SFX_URL);
        this.saiyanScreamAudio.volume = 0.78;
      }
      this.saiyanScreamAudio.currentTime = 0;
      void this.saiyanScreamAudio.play().catch(error => console.warn("[LiveFX] Super Saiyan scream SFX could not start:", error));
    } catch (error) {
      console.warn("[LiveFX] Super Saiyan scream SFX is unavailable:", error);
    }

    this.saiyanAuraActive = true;
    this.saiyanAuraPaused = false;
    void this.startGaplessAuraLoop();
  }

  stop(cue?: EffectAudioCue): void {
    if (!cue || cue === "super-saiyan") {
      this.saiyanAuraActive = false;
      this.saiyanAuraPaused = false;
      this.stopAuraSource();
      if (this.saiyanScreamAudio) {
        this.saiyanScreamAudio.pause();
        this.saiyanScreamAudio.currentTime = 0;
      }
    }
  }

  pauseSaiyanAura(): void {
    if (!this.saiyanAuraActive || this.saiyanAuraPaused) return;
    this.saiyanAuraPaused = true;
    this.stopAuraSource();
  }

  resumeSaiyanAura(): void {
    if (!this.saiyanAuraActive || !this.saiyanAuraPaused) return;
    this.saiyanAuraPaused = false;
    void this.startGaplessAuraLoop();
  }

  dispose(): void {
    this.stop();
    this.saiyanScreamAudio = null;
    this.auraBuffer = null;
    this.auraBufferLoading = null;
    const ctx = this.context;
    this.context = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  startKamehamehaCharge(): void {}

  playKamehamehaBlast(): void {}

  stopKamehameha(): void {}

  private getContext(): AudioContext | null {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    if (!this.context || this.context.state === "closed") {
      this.context = new AudioContextClass();
    }
    return this.context;
  }

  private async loadAuraBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.auraBuffer) return this.auraBuffer;
    if (!this.auraBufferLoading) {
      this.auraBufferLoading = fetch(SAIYAN_AURA_LOOP_URL)
        .then(res => res.arrayBuffer())
        .then(data => ctx.decodeAudioData(data))
        .then(decoded => {
          this.auraBuffer = decoded;
          return decoded;
        })
        .catch(error => {
          console.warn("[LiveFX] Could not decode Super Saiyan aura loop:", error);
          this.auraBufferLoading = null;
          return null;
        });
    }
    return this.auraBufferLoading;
  }

  private stopAuraSource(): void {
    if (this.auraSource) {
      try { this.auraSource.stop(); } catch { /* already stopped */ }
      try { this.auraSource.disconnect(); } catch { /* ignore */ }
      this.auraSource = null;
    }
    if (this.auraGain) {
      try { this.auraGain.disconnect(); } catch { /* ignore */ }
      this.auraGain = null;
    }
  }

  private async startGaplessAuraLoop(): Promise<void> {
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }
    const buffer = await this.loadAuraBuffer(ctx);
    if (!buffer || !this.saiyanAuraActive || this.saiyanAuraPaused || ctx.state !== "running") return;

    this.stopAuraSource();
    const { loopStart, loopEnd } = findLoopBounds(buffer);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.auraVolume, ctx.currentTime);

    source.connect(gain);
    gain.connect(ctx.destination);
    source.start(0, loopStart);

    this.auraSource = source;
    this.auraGain = gain;
  }
}
