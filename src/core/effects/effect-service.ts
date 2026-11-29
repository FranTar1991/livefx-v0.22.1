import type { DetectionRuleId, EffectId, LiveEvent } from "../../shared/contracts";
import type { EventBus } from "../../shared/event-bus";
import { EffectRegistry } from "./effect-registry";

/** Owns effect instances and indefinite-effect lifecycle, independent of rendering. */
export class EffectService {
  private sequence = 0;
  private readonly indefiniteEffects = new Map<string, { effectId: EffectId; triggerId: string }>();

  constructor(
    private readonly registry: EffectRegistry,
    private readonly events: EventBus<LiveEvent>
  ) {}

  trigger(id: EffectId, durationOverride?: number | null, ruleId?: DetectionRuleId): { ok: true; triggerId: string } {
    const definition = this.registry.get(id);
    if (!definition || !definition.enabled) throw new Error(`Effect is unavailable: ${id}`);

    const effectiveDuration = durationOverride === undefined ? definition.durationMs : durationOverride;
    if (effectiveDuration !== null && (!Number.isFinite(effectiveDuration) || effectiveDuration < 0)) {
      throw new Error(`Invalid duration for effect: ${id}`);
    }

    const at = Date.now();
    const triggerId = `${at}-${++this.sequence}`;
    if (effectiveDuration === null) {
      // Starting or switching to an indefinite transformation replaces any active indefinite transformation.
      for (const [activeTriggerId, active] of this.indefiniteEffects) {
        this.indefiniteEffects.delete(activeTriggerId);
        this.events.emit({
          type: "effect.stopped",
          effectId: active.effectId,
          triggerId: activeTriggerId,
          reason: active.effectId === id ? "replaced" : "switched",
          at
        });
      }
      this.indefiniteEffects.set(triggerId, { effectId: id, triggerId });
    }
    this.events.emit({
      type: "effect.triggered",
      effectId: id,
      triggerId,
      durationMs: effectiveDuration,
      ...(ruleId ? { ruleId } : {}),
      at
    });
    return { ok: true, triggerId };
  }

  hasActiveEffect(id: EffectId): boolean {
    for (const active of this.indefiniteEffects.values()) {
      if (active.effectId === id) return true;
    }
    return false;
  }

  stopAllIndefiniteEffects(reason = "gesture-stop"): number {
    return this.stopIndefiniteEffectsForEffectIds(
      [...new Set([...this.indefiniteEffects.values()].map(effect => effect.effectId))],
      reason
    );
  }

  /** Stop active indefinite instances for a selected set of effect definitions. */
  stopIndefiniteEffectsForEffectIds(effectIds: readonly EffectId[], reason = "gesture-stop"): number {
    const selected = new Set(effectIds);
    const at = Date.now();
    let stopped = 0;
    for (const [triggerId, effect] of [...this.indefiniteEffects.entries()]) {
      if (!selected.has(effect.effectId)) continue;
      this.indefiniteEffects.delete(triggerId);
      this.events.emit({ type: "effect.stopped", effectId: effect.effectId, triggerId, reason, at });
      stopped += 1;
    }
    return stopped;
  }

  isEffectEnabled(id: EffectId): boolean {
    return Boolean(this.registry.get(id)?.enabled);
  }

  activeIndefiniteCount(): number { return this.indefiniteEffects.size; }
}
