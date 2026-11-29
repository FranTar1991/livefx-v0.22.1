import type { EffectDefinition, EffectId } from "../../shared/contracts";
import { ALL_EFFECT_DEFINITIONS } from "../../effects/definitions";

const ACTIVE_CATALOG_IDS = new Set<EffectId>(["demon-transformation", "super-saiyan"]);

/** Single source of truth for effect presentation, duration, and mandatory sound. */
export class EffectRegistry {
  private readonly definitions: EffectDefinition[] = ALL_EFFECT_DEFINITIONS.map(item => ({ ...item }));

  list(options?: { includeDisabled?: boolean }): EffectDefinition[] {
    return this.definitions
      .filter(item => (options?.includeDisabled ? ACTIVE_CATALOG_IDS.has(item.id) || item.enabled : item.enabled))
      .map(item => ({ ...item }));
  }

  get(id: EffectId): EffectDefinition | undefined {
    const found = this.definitions.find(item => item.id === id);
    return found ? { ...found } : undefined;
  }

  setEnabled(id: EffectId, enabled: boolean): EffectDefinition | undefined {
    const found = this.definitions.find(item => item.id === id);
    if (!found) return undefined;
    found.enabled = enabled;
    return { ...found };
  }
}
