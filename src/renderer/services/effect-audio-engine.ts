import type { EffectAudioCue } from "../../shared/contracts";

/** Lightweight synthesized cues; no external audio assets or network requests. */
export class EffectAudioEngine {
  private context: AudioContext | null = null;

  unlock(): void {
    const context = this.getContext();
    if (context?.state === "suspended") {
      // Call this directly from Start LiveFX / an effect button click so later
      // event-driven cues can play without relying on a second user gesture.
      void context.resume().catch(error => console.warn("[LiveFX] Audio could not be unlocked:", error));
    }
  }

  play(cue: EffectAudioCue): void {
    const context = this.getContext();
    if (!context) return;
    try {
      const resume = context.state === "suspended" ? context.resume() : Promise.resolve();
      void resume.then(() => {
        if (context.state !== "running") return;
        const now = context.currentTime + 0.025;
        switch (cue) {
          case "clap": this.noiseBurst(context, now, 9, 0.105, 0.13, 900, 0.48); break;
          case "party": this.notes(context, now, [523, 659, 784, 659, 880, 784], 0.16, "square", 0.11); break;
          case "crickets": this.notes(context, now, [4200, 4700, 4200, 4900], 0.12, "sine", 0.045, 0.19); break;
          case "horror": this.notes(context, now, [110, 103.8, 82.4, 55], 0.42, "sawtooth", 0.15, 0.17); break;
          case "fire": this.noiseBurst(context, now, 5, 0.19, 0.2, 180, 0.22); break;
          case "ice": this.notes(context, now, [1318, 1760, 2093, 1760], 0.18, "sine", 0.12, 0.09); break;
          case "suspense": this.notes(context, now, [73.4, 55, 65.4, 49], 0.43, "triangle", 0.1, 0.2); break;
          case "demon": this.demonGrowl(context, now); break;
          case "heart": this.notes(context, now, [523.25, 659.25, 783.99, 1046.5], 0.16, "sine", 0.1, 0.055); break;
          case "super-saiyan": this.notes(context, now, [110, 164.8, 220, 329.6, 440, 659.3, 880], 0.23, "sawtooth", 0.095, 0.035); this.noiseBurst(context, now + 0.08, 4, 0.16, 0.28, 240, 0.09); break;
          case "sad": this.sadMusic(context, now); break;
          case "happy": this.notes(context, now, [523.3, 659.3, 784, 1046.5], 0.15, "triangle", 0.12, 0.04); break;
          case "thumbs-up": this.notes(context, now, [587.3, 784, 1174.7], 0.14, "sine", 0.1, 0.04); break;
        }
      }).catch(error => console.warn("[LiveFX] Effect audio could not start:", error));
    } catch (error) {
      console.warn("[LiveFX] Effect audio is unavailable:", error);
    }
  }

  private getContext(): AudioContext | null {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    if (!this.context || this.context.state === "closed") this.context = new AudioContextClass();
    return this.context;
  }

  dispose(): void {
    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") void context.close();
  }



  /** A soft D-minor ambient bed and descending melody, scheduled for the sad overlay's lifetime. */
  private sadMusic(context: AudioContext, start: number): void {
    const duration = 2.9;
    const chord = [73.42, 146.83, 174.61, 220];
    chord.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.setValueAtTime(frequency, start);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(index === 0 ? 230 : 720, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(index === 0 ? 0.018 : 0.012, start + 0.42);
      gain.gain.setValueAtTime(index === 0 ? 0.018 : 0.012, start + 2.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    });
    this.notes(context, start + 0.12, [440, 392, 349.23, 293.66, 261.63], 0.43, "sine", 0.042, 0.13);
  }

  private demonGrowl(context: AudioContext, start: number): void {
    const oscillator = context.createOscillator();
    const sub = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = "sawtooth";
    sub.type = "triangle";
    oscillator.frequency.setValueAtTime(92, start);
    oscillator.frequency.exponentialRampToValueAtTime(38, start + 1.05);
    sub.frequency.setValueAtTime(46, start);
    sub.frequency.exponentialRampToValueAtTime(28, start + 1.15);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, start);
    filter.frequency.exponentialRampToValueAtTime(115, start + 1.05);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.19, start + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
    oscillator.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    sub.start(start);
    oscillator.stop(start + 1.3);
    sub.stop(start + 1.3);
    this.noiseBurst(context, start + 0.02, 2, 0.36, 0.38, 120, 0.065);
  }

  private notes(context: AudioContext, start: number, frequencies: number[], noteLength: number, type: OscillatorType, volume: number, gap = 0.07): void {
    frequencies.forEach((frequency, index) => {
      const at = start + index * (noteLength + gap);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + noteLength);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + noteLength + 0.02);
    });
  }

  private noiseBurst(context: AudioContext, start: number, count: number, interval: number, duration: number, highpass: number, volume: number): void {
    const length = Math.floor(context.sampleRate * duration);
    for (let index = 0; index < count; index += 1) {
      const at = start + index * interval;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let sample = 0; sample < length; sample += 1) {
        channel[sample] = (Math.random() * 2 - 1) * Math.pow(1 - sample / length, 5);
      }
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      source.buffer = buffer;
      filter.type = "highpass";
      filter.frequency.value = highpass;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(context.destination);
      source.start(at);
      source.stop(at + duration);
    }
  }
}
