import type { EffectDefinition } from "../../shared/contracts";

export interface Effect {
  definition: EffectDefinition;
  activate(): void;
  deactivate(): void;
}