import type { DetectionRuleId } from "../../shared/contracts";
import { DetectionRegistry } from "./detection-registry";
import { EffectService } from "../effects/effect-service";

export type DetectionResult =
  | { accepted: true; triggered: true; ruleId: DetectionRuleId }
  | { accepted: false; triggered: false; reason: "unknown-rule" | "duplicate" | "cooldown" | "low-confidence" | "indefinite-active" | "effect-disabled" };

/** Central gate for all detection inputs. Adapters report a detection; this service applies policy. */
export class DetectionService {
  private readonly lastTriggeredAt = new Map<DetectionRuleId, number>();
  private readonly recentSourceEvents = new Map<string, number>();
  private sequence = 0;

  constructor(
    private readonly registry: DetectionRegistry,
    private readonly effects: EffectService
  ) {}

  activate(ruleId: DetectionRuleId, sourceEventId: string, confidence = 1, now = Date.now()): DetectionResult {
    const rule = this.registry.get(ruleId);
    if (!rule) return { accepted: false, triggered: false, reason: "unknown-rule" };
    if (!Number.isFinite(confidence) || confidence < rule.minimumConfidence) {
      return { accepted: false, triggered: false, reason: "low-confidence" };
    }
    const sourceId = typeof sourceEventId === "string" ? sourceEventId.trim().slice(0, 180) : "";
    if (!sourceId) return { accepted: false, triggered: false, reason: "duplicate" };
    this.prune(now);
    const dedupeKey = `${ruleId}:${sourceId}`;
    if (this.recentSourceEvents.has(dedupeKey)) return { accepted: false, triggered: false, reason: "duplicate" };
    const previous = this.lastTriggeredAt.get(ruleId);
    if (previous !== undefined && now - previous < rule.cooldownMs) {
      this.remember(dedupeKey, now);
      return { accepted: false, triggered: false, reason: "cooldown" };
    }
    if (rule.effectId && !this.effects.isEffectEnabled(rule.effectId)) {
      return { accepted: false, triggered: false, reason: "effect-disabled" };
    }
    if (rule.effectId && rule.durationMs === null && this.effects.activeIndefiniteCount() > 0) {
      return { accepted: false, triggered: false, reason: "indefinite-active" };
    }

    this.remember(dedupeKey, now);
    this.lastTriggeredAt.set(ruleId, now);
    if (rule.effectId) {
      // Detection configuration owns duration behavior. The effect registry
      // owns presentation/audio, while this rule owns finite vs indefinite.
      this.effects.trigger(rule.effectId, rule.durationMs, rule.id);
    } else if (rule.action === "stop-all-indefinite-effects") {
      // Stop all effects configured with durationMs=null across any method.
      const indefiniteIds = this.registry.list()
        .filter(candidate => candidate.durationMs === null && candidate.effectId)
        .map(candidate => candidate.effectId!);
      this.effects.stopIndefiniteEffectsForEffectIds(indefiniteIds, "victory-sign");
    } else return { accepted: false, triggered: false, reason: "unknown-rule" };
    this.sequence += 1;
    return { accepted: true, triggered: true, ruleId };
  }

  reset(): void {
    this.lastTriggeredAt.clear();
    this.recentSourceEvents.clear();
    this.sequence = 0;
  }

  getSequence(): number { return this.sequence; }

  private remember(key: string, now: number): void {
    this.recentSourceEvents.set(key, now);
    while (this.recentSourceEvents.size > 512) {
      const oldest = this.recentSourceEvents.keys().next().value as string | undefined;
      if (!oldest) break;
      this.recentSourceEvents.delete(oldest);
    }
  }

  private prune(now: number): void {
    for (const [key, at] of this.recentSourceEvents) {
      if (now - at > 120_000) this.recentSourceEvents.delete(key);
    }
  }
}
