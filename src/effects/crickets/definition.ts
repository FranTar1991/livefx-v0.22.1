import type { EffectDefinition } from "../../shared/contracts";

export const cricketsEffect: EffectDefinition = {
  id: "crickets",
  name: "Qué aburrido",
  triggerPhrase: "manual",
  description: "Awkward silence and cricket chirps",
  enabled: true,
  durationMs: 4200,
  visual: "crickets",
  audioCue: "crickets",
  overlayTitle: "...CRICKETS..."
};
