import type {
  DetectionAction, DetectionCategory, DetectionMethod, DetectionRuleId, DetectionRuleSummary,
  DetectionTriggerKind, EffectId
} from "./contracts";

export interface EvilLaughTuning {
  /** Require clearly voiced, energetic laugh bursts rather than ordinary speech. */
  minimumRms: number;
  minimumZeroCrossingRate: number;
  maximumZeroCrossingRate: number;
  maximumCrestFactor: number;
  minimumPulseCount: number;
  minimumPulseDurationMs: number;
  maximumPulseDurationMs: number;
  minimumGapMs: number;
  maximumGapMs: number;
  maximumPulseIntervalMs: number;
  maximumIntervalDeviationMs: number;
  analysisWindowMs: number;
}

export type FacialExpressionTuning =
  | {
      expression: "happy";
      minimumSmilePerSide: number;
      minimumSmileAverage: number;
      minimumCheekPerSide: number;
      minimumCheekAverage: number;
    }
  | {
      expression: "sad";
      minimumFrownPerSide: number;
      minimumFrownAverage: number;
      minimumInnerBrow: number;
      minimumSupportingTension: number;
    };

export type DetectionTrigger =
  | { kind: "audio-pattern"; pattern: "sustained-yell" | "evil-laugh" | "hand-clap"; evilLaughTuning?: EvilLaughTuning }
  | { kind: "facial-expression"; expression: "sad" | "happy"; facialTuning: FacialExpressionTuning }
  | { kind: "hand-gesture"; gesture: "thumbs-up" | "victory-sign" };

export interface DetectionRule {
  id: DetectionRuleId;
  method: DetectionMethod;
  category: DetectionCategory;
  name: string;
  description: string;
  trigger: DetectionTrigger;
  effectId?: EffectId;
  action?: DetectionAction;
  durationMs: number | null;
  cooldownMs: number;
  minimumConfidence: number;
  /** How long a camera expression must remain confidently present before activation. */
  stabilityMs?: number;
}

/** Declarative detection catalog: add triggers and thresholds here, not in UI components. */
export const DETECTION_RULES: readonly DetectionRule[] = [
  {
    id: "voice.super-saiyan-yell", method: "voice", category: "plays-indefinitely",
    name: "Super Saiyan Transformation", description: "A sustained, powerful voiced yell (AHHH).",
    trigger: { kind: "audio-pattern", pattern: "sustained-yell" }, effectId: "super-saiyan",
    durationMs: null, cooldownMs: 3500, minimumConfidence: 0.72
  },
  {
    id: "voice.evil-laugh", method: "voice", category: "plays-indefinitely",
    name: "Evil Transformation", description: "A deliberately exaggerated, rhythmic laugh with at least six distinct high-energy voiced bursts.",
    trigger: {
      kind: "audio-pattern", pattern: "evil-laugh",
      evilLaughTuning: {
        minimumRms: 0.14,
        minimumZeroCrossingRate: 0.055,
        maximumZeroCrossingRate: 0.17,
        maximumCrestFactor: 2.6,
        minimumPulseCount: 6,
        minimumPulseDurationMs: 95,
        maximumPulseDurationMs: 160,
        minimumGapMs: 55,
        maximumGapMs: 145,
        maximumPulseIntervalMs: 290,
        maximumIntervalDeviationMs: 28,
        analysisWindowMs: 2400
      }
    },
    effectId: "demon-transformation", durationMs: null, cooldownMs: 12_000, minimumConfidence: 0.97
  },
  {
    id: "voice.hand-clap", method: "voice", category: "plays-for-a-few-seconds",
    name: "Applause", description: "A sharp hand clap detected through the microphone.",
    trigger: { kind: "audio-pattern", pattern: "hand-clap" }, effectId: "applause",
    durationMs: 2600, cooldownMs: 1100, minimumConfidence: 0.72
  },
  {
    id: "facial.sad-expression", method: "facial", category: "plays-for-a-few-seconds",
    name: "Sad", description: "A sustained sad expression adds oversized crying eyes and a short sad music bed.",
    trigger: {
      kind: "facial-expression", expression: "sad",
      facialTuning: {
        expression: "sad", minimumFrownPerSide: 0.22, minimumFrownAverage: 0.30,
        minimumInnerBrow: 0.22, minimumSupportingTension: 0.12
      }
    }, effectId: "sad",
    durationMs: 3000, cooldownMs: 5000, minimumConfidence: 0.72, stabilityMs: 420
  },
  {
    id: "facial.happy-expression", method: "facial", category: "plays-for-a-few-seconds",
    name: "Happy", description: "A strong, broad smile adds an exaggerated animated grin over your mouth.",
    trigger: {
      kind: "facial-expression", expression: "happy",
      facialTuning: {
        expression: "happy", minimumSmilePerSide: 0.58, minimumSmileAverage: 0.68,
        minimumCheekPerSide: 0.16, minimumCheekAverage: 0.22
      }
    }, effectId: "happy",
    durationMs: 3000, cooldownMs: 3800, minimumConfidence: 0.72, stabilityMs: 320
  },
  {
    id: "gesture.thumbs-up", method: "gesture", category: "start-effects",
    name: "Thumbs Up", description: "Raise one thumb while the other fingers remain curled.",
    trigger: { kind: "hand-gesture", gesture: "thumbs-up" }, effectId: "thumbs-up",
    durationMs: 2400, cooldownMs: 1800, minimumConfidence: 0.8
  },
  {
    id: "gesture.stop-indefinite-effects", method: "gesture", category: "stop-effects",
    name: "Stop All Indefinite Effects", description: "Show the Victory Sign (✌️) toward the camera to stop all indefinite effects.",
    trigger: { kind: "hand-gesture", gesture: "victory-sign" }, action: "stop-all-indefinite-effects",
    durationMs: 0, cooldownMs: 1200, minimumConfidence: 0.82
  }
] as const;

export function listDetectionRuleSummaries(): DetectionRuleSummary[] {
  return DETECTION_RULES.map(rule => ({
    id: rule.id,
    method: rule.method,
    category: rule.category,
    name: rule.name,
    description: rule.description,
    triggerKind: rule.trigger.kind as DetectionTriggerKind,
    ...(rule.effectId ? { effectId: rule.effectId } : {}),
    ...(rule.action ? { action: rule.action } : {}),
    durationMs: rule.durationMs,
    cooldownMs: rule.cooldownMs,
    ...(rule.stabilityMs !== undefined ? { stabilityMs: rule.stabilityMs } : {})
  }));
}

export function getDetectionRule(id: DetectionRuleId): DetectionRule | undefined {
  return DETECTION_RULES.find(rule => rule.id === id);
}

export function getDetectionRulesFor(method: DetectionMethod): readonly DetectionRule[] {
  return DETECTION_RULES.filter(rule => rule.method === method);
}

/** Validates the category/trigger/duration contract before the app starts. */
export function validateDetectionRules(rules: readonly DetectionRule[] = DETECTION_RULES): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.id)) errors.push(`Duplicate detection rule id: ${rule.id}`);
    seen.add(rule.id);
    if (!Number.isFinite(rule.cooldownMs) || rule.cooldownMs < 0) errors.push(`${rule.id}: cooldownMs must be zero or greater.`);
    if (!Number.isFinite(rule.minimumConfidence) || rule.minimumConfidence < 0 || rule.minimumConfidence > 1) errors.push(`${rule.id}: minimumConfidence must be between 0 and 1.`);
    if (rule.stabilityMs !== undefined && (!Number.isFinite(rule.stabilityMs) || rule.stabilityMs < 100 || rule.stabilityMs > 2000)) errors.push(`${rule.id}: stabilityMs must be between 100 and 2000.`);

    const hasEffect = Boolean(rule.effectId);
    const hasAction = Boolean(rule.action);
    const finiteDuration = typeof rule.durationMs === "number" && Number.isFinite(rule.durationMs) && rule.durationMs > 0;
    const indefiniteDuration = rule.durationMs === null;

    if (rule.method === "voice") {
      if (rule.category !== "plays-indefinitely" && rule.category !== "plays-for-a-few-seconds") errors.push(`${rule.id}: voice rules must use a voice duration category.`);
      if (rule.trigger.kind !== "audio-pattern") errors.push(`${rule.id}: voice rules require a microphone audio pattern.`);
      if (!hasEffect || hasAction) errors.push(`${rule.id}: voice rules must define exactly one effect.`);
      if (rule.category === "plays-indefinitely" && !indefiniteDuration) errors.push(`${rule.id}: indefinite voice effects must have durationMs=null.`);
      if (rule.category === "plays-for-a-few-seconds" && !finiteDuration) errors.push(`${rule.id}: temporary voice effects require a positive duration.`);
      if (rule.trigger.kind === "audio-pattern" && rule.trigger.pattern === "evil-laugh" && !rule.trigger.evilLaughTuning) errors.push(`${rule.id}: evil-laugh requires explicit strict acoustic tuning.`);
    } else if (rule.method === "facial") {
      if (rule.category !== "plays-for-a-few-seconds" || rule.trigger.kind !== "facial-expression") errors.push(`${rule.id}: facial rules must be temporary facial-expression effects.`);
      if (!hasEffect || hasAction || !finiteDuration) errors.push(`${rule.id}: facial rules require one effect and a positive duration.`);
      if (rule.stabilityMs === undefined) errors.push(`${rule.id}: facial rules must define a stability window.`);
      if (rule.trigger.kind === "facial-expression") {
        const tuning = rule.trigger.facialTuning;
        if (tuning.expression !== rule.trigger.expression) errors.push(`${rule.id}: facial tuning must match the configured expression.`);
        for (const [key, value] of Object.entries(tuning)) {
          if (key === "expression") continue;
          if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
            errors.push(`${rule.id}: facial tuning ${key} must be between 0 and 1.`);
          }
        }
      }
    } else if (rule.method === "gesture") {
      if (rule.trigger.kind !== "hand-gesture") errors.push(`${rule.id}: gesture rules require a hand-gesture trigger.`);
      if (rule.category === "start-effects") {
        if (!hasEffect || hasAction || !finiteDuration) errors.push(`${rule.id}: Start Effects rules require one temporary effect.`);
      } else if (rule.category === "stop-effects") {
        if (rule.action !== "stop-all-indefinite-effects" || hasEffect || rule.durationMs !== 0) errors.push(`${rule.id}: Stop Effects rules require the stop-all action, no effectId, and durationMs=0.`);
      } else errors.push(`${rule.id}: gesture rules must use Start Effects or Stop Effects.`);
    }
  }
  return errors;
}
