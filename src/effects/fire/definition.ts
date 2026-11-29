import type { EffectDefinition } from "../../shared/contracts";

export const fireEffect: EffectDefinition = {
  id: "fire",
  name: "Fuego",
  triggerPhrase: "manual",
  description: "Flames and a rising fire sound",
  enabled: true,
  durationMs: 5000,
  visual: "fire",
  audioCue: "fire",
  overlayTitle: "ON FIRE!"
};
