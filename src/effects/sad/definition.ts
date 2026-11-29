import type { EffectDefinition } from "../../shared/contracts";

export const sadEffect: EffectDefinition = {
  id: "sad",
  name: "Sad",
  triggerPhrase: "sad facial expression",
  description: "Oversized animated crying eyes with a short melancholic music bed",
  enabled: true,
  durationMs: 3000,
  visual: "sad",
  audioCue: "sad",
  overlayTitle: "WHY SO SAD?",
  tracking: { face: true }
};
