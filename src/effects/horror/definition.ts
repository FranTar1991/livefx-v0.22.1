import type { EffectDefinition } from "../../shared/contracts";

export const horrorEffect: EffectDefinition = {
  id: "horror",
  name: "Qué miedo",
  triggerPhrase: "manual",
  description: "Dark horror atmosphere and sting",
  enabled: true,
  durationMs: 5000,
  visual: "horror",
  audioCue: "horror",
  overlayTitle: "DON'T LOOK BEHIND YOU"
};
