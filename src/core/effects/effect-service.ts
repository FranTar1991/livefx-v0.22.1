import type { EffectId, LiveEvent } from "../../shared/contracts";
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

  trigger(id: EffectId, durationOverride?: number | null): { ok: true; triggerId: string } {
    const definition = this.registry.get(id);
    if (!definition || !definition.enabled) throw new Error(`Effect is unavailable: ${id}`);

    const effectiveDuration = durationOverride === undefined ? definition.durationMs : durationOverride;
    if (effectiveDuration !== null && (!Number.isFinite(effectiveDuration) || effectiveDuration < 0)) {
      throw new Error(`Invalid duration for effect: ${id}`);
    }

    const at = Date.now();
    const triggerId = `${at}-${++this.sequence}`;
    if (effectiveDuration === null) {
      // Restarting the same indefinite effect replaces its previous instance.
      for (const [activeTriggerId, active] of this.indefiniteEffects) {
        if (active.effectId === id) {
          this.indefiniteEffects.delete(activeTriggerId);
          this.events.emit({ type: "effect.stopped", effectId: id, triggerId: activeTriggerId, reason: "replaced", at });
        }
      }
      this.indefiniteEffects.set(triggerId, { effectId: id, triggerId });
    }
    this.events.emit({ type: "effect.triggered", effectId: id, triggerId, durationMs: effectiveDuration, at });
    return { ok: true, triggerId };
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

  activeIndefiniteCount(): number { return this.indefiniteEffects.size; }
}
