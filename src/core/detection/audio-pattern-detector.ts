import type { AudioInputFeatures, DetectionRuleId } from "../../shared/contracts";
import { getDetectionRulesFor, type DetectionTrigger, type EvilLaughTuning } from "../../shared/detection-config";

export interface AudioPatternMatch { ruleId: DetectionRuleId; confidence: number }
interface LaughPulse { start: number; end: number; duration: number }

/**
 * Classifies acoustic features computed by the native microphone helper.
 * Raw microphone samples never enter the Electron process. The evil-laugh
 * matcher uses strict, configuration-driven rhythm/energy checks so ordinary
 * speech, music, and transient sounds do not activate the demon effect.
 */
export class AudioPatternDetector {
  private readonly ruleIds = new Map<Extract<DetectionTrigger, { kind: "audio-pattern" }>['pattern'], DetectionRuleId>();
  private evilLaughTuning: EvilLaughTuning = {
    minimumRms: 0.085, minimumZeroCrossingRate: 0.025, maximumZeroCrossingRate: 0.24,
    maximumCrestFactor: 4.3, minimumPulseCount: 5, minimumPulseDurationMs: 80,
    maximumPulseDurationMs: 250, minimumGapMs: 55, maximumGapMs: 230,
    maximumPulseIntervalMs: 480, maximumIntervalDeviationMs: 105, analysisWindowMs: 2800
  };
  private noiseFloor = 0.006;
  private lastFrameAt = 0;
  private clapCooldownUntil = 0;
  private yellStartedAt: number | null = null;
  private yellLastActiveAt = 0;
  private yellLatched = false;
  private laughPulseStartedAt: number | null = null;
  private laughLastActiveAt = 0;
  private laughPulses: LaughPulse[] = [];
  private laughLatched = false;
  private exhaleStartedAt: number | null = null;
  private exhaleLastActiveAt = 0;
  private exhaleLatched = false;

  constructor() {
    for (const rule of getDetectionRulesFor("voice")) {
      if (rule.trigger.kind !== "audio-pattern") continue;
      this.ruleIds.set(rule.trigger.pattern, rule.id);
      if (rule.trigger.pattern === "evil-laugh" && rule.trigger.evilLaughTuning) {
        this.evilLaughTuning = { ...rule.trigger.evilLaughTuning };
      }
    }
  }

  process(frame: AudioInputFeatures): AudioPatternMatch[] {
    if (![frame.at, frame.rms, frame.peak, frame.zeroCrossingRate].every(Number.isFinite)) return [];
    if (frame.rms < 0 || frame.peak < 0 || frame.zeroCrossingRate < 0 || frame.zeroCrossingRate > 1) return [];
    if (this.lastFrameAt > 0 && (frame.at <= this.lastFrameAt || frame.at - this.lastFrameAt > 650)) this.resetTransientState();
    const frameStep = this.lastFrameAt > 0 ? Math.max(1, frame.at - this.lastFrameAt) : 40;
    this.lastFrameAt = frame.at;

    const threshold = Math.max(0.026, this.noiseFloor * 3.6);
    const voicedEnergy = frame.rms >= threshold && frame.zeroCrossingRate >= 0.018 && frame.zeroCrossingRate <= 0.34;
    const crestFactor = frame.peak / Math.max(frame.rms, 0.001);
    const detected: AudioPatternMatch[] = [];

    const clapRuleId = this.ruleIds.get("hand-clap");
    if (clapRuleId && frame.at >= this.clapCooldownUntil && frame.peak >= 0.38 && frame.rms >= 0.024 && crestFactor >= 4.2) {
      const confidence = Math.min(0.98, 0.72 + Math.min(0.2, (frame.peak - 0.38) * 0.3) + Math.min(0.06, (crestFactor - 4.2) * 0.015));
      detected.push({ ruleId: clapRuleId, confidence });
      this.clapCooldownUntil = frame.at + 950;
    }

    // Super Saiyan requires a nearly continuous held yell. Short laugh syllables
    // are separated by silence and therefore re-arm instead of accumulating.
    const yellEnergy = voicedEnergy && frame.rms >= Math.max(0.036, this.noiseFloor * 4.2) && crestFactor < 5.8;
    if (yellEnergy) {
      if (this.yellLastActiveAt === 0 || frame.at - this.yellLastActiveAt > 130) this.yellStartedAt = frame.at;
      this.yellLastActiveAt = frame.at;
      const yellRuleId = this.ruleIds.get("sustained-yell");
      if (yellRuleId && !this.yellLatched && this.yellStartedAt !== null && frame.at - this.yellStartedAt >= 650) {
        const confidence = Math.min(0.97, 0.72 + Math.min(0.22, (frame.rms - 0.036) * 1.5));
        detected.push({ ruleId: yellRuleId, confidence });
        this.yellLatched = true;
      }
    } else if (this.yellLastActiveAt > 0 && frame.at - this.yellLastActiveAt > 130) {
      this.yellStartedAt = null;
      this.yellLastActiveAt = 0;
      this.yellLatched = false;
    }

    const tuning = this.evilLaughTuning;
    const laughEnergy = voicedEnergy &&
      frame.rms >= Math.max(tuning.minimumRms, this.noiseFloor * 5.5) &&
      frame.zeroCrossingRate >= tuning.minimumZeroCrossingRate &&
      frame.zeroCrossingRate <= tuning.maximumZeroCrossingRate &&
      crestFactor <= tuning.maximumCrestFactor;

    if (laughEnergy) {
      this.laughPulseStartedAt ??= frame.at;
      this.laughLastActiveAt = frame.at;
    } else if (this.laughPulseStartedAt !== null && frame.at - this.laughLastActiveAt >= 60) {
      const duration = this.laughLastActiveAt - this.laughPulseStartedAt + frameStep;
      if (duration >= tuning.minimumPulseDurationMs && duration <= tuning.maximumPulseDurationMs) {
        this.laughPulses.push({ start: this.laughPulseStartedAt, end: this.laughLastActiveAt, duration });
      }
      this.laughPulseStartedAt = null;
      this.laughPulses = this.laughPulses.filter(pulse => frame.at - pulse.end <= tuning.analysisWindowMs);

      if (!this.laughLatched && this.hasExaggeratedLaughRhythm()) {
        const laughRuleId = this.ruleIds.get("evil-laugh");
        if (laughRuleId) {
          const confidence = Math.min(0.99, 0.97 + Math.min(0.02, (this.laughPulses.length - tuning.minimumPulseCount) * 0.005));
          detected.push({ ruleId: laughRuleId, confidence });
          this.laughLatched = true;
        }
      }
    }

    if (this.laughLatched && this.laughLastActiveAt > 0 && frame.at - this.laughLastActiveAt > 900) {
      this.laughPulses = [];
      this.laughPulseStartedAt = null;
      this.laughLastActiveAt = 0;
      this.laughLatched = false;
    }

    if (!voicedEnergy && frame.rms < 0.045) {
      this.noiseFloor = Math.max(0.001, Math.min(0.04, this.noiseFloor * 0.965 + frame.rms * 0.035));
    }
    return detected;
  }

  /** Detects an intentional noticeable exhalation of air (sustained broadband breath energy). */
  detectExhale(frame: AudioInputFeatures): boolean {
    if (![frame.at, frame.rms, frame.peak, frame.zeroCrossingRate].every(Number.isFinite)) return false;
    const crestFactor = frame.peak / Math.max(frame.rms, 0.001);
    const breathEnergy =
      frame.rms >= Math.max(0.018, this.noiseFloor * 2.8) &&
      frame.zeroCrossingRate >= 0.24 &&
      crestFactor < 4.8;
    if (breathEnergy) {
      if (this.exhaleLastActiveAt === 0 || frame.at - this.exhaleLastActiveAt > 90) {
        this.exhaleStartedAt = frame.at;
      }
      this.exhaleLastActiveAt = frame.at;
      if (!this.exhaleLatched && this.exhaleStartedAt !== null && frame.at - this.exhaleStartedAt >= 200) {
        this.exhaleLatched = true;
        return true;
      }
    } else if (this.exhaleLastActiveAt > 0 && frame.at - this.exhaleLastActiveAt > 150) {
      this.exhaleStartedAt = null;
      this.exhaleLastActiveAt = 0;
      this.exhaleLatched = false;
    }
    return false;
  }

  reset(): void {
    this.noiseFloor = 0.006;
    this.lastFrameAt = 0;
    this.clapCooldownUntil = 0;
    this.resetTransientState();
  }

  private hasExaggeratedLaughRhythm(): boolean {
    const tuning = this.evilLaughTuning;
    const pulses = this.laughPulses.slice(-tuning.minimumPulseCount);
    if (pulses.length < tuning.minimumPulseCount) return false;

    const gaps: number[] = [];
    const intervals: number[] = [];
    for (let index = 1; index < pulses.length; index += 1) {
      const gap = pulses[index].start - pulses[index - 1].end;
      const interval = pulses[index].start - pulses[index - 1].start;
      if (gap < tuning.minimumGapMs || gap > tuning.maximumGapMs || interval > tuning.maximumPulseIntervalMs) return false;
      gaps.push(gap);
      intervals.push(interval);
    }

    const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    const deviation = intervals.reduce((sum, value) => sum + Math.abs(value - mean), 0) / intervals.length;
    const durations = pulses.map(pulse => pulse.duration);
    const durationSpread = Math.max(...durations) - Math.min(...durations);
    return deviation <= tuning.maximumIntervalDeviationMs && durationSpread <= 120;
  }

  private resetTransientState(): void {
    this.yellStartedAt = null;
    this.yellLastActiveAt = 0;
    this.yellLatched = false;
    this.laughPulseStartedAt = null;
    this.laughLastActiveAt = 0;
    this.laughPulses = [];
    this.laughLatched = false;
    this.exhaleStartedAt = null;
    this.exhaleLastActiveAt = 0;
    this.exhaleLatched = false;
  }
}
