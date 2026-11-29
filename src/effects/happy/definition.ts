import type { EffectDefinition } from "../../shared/contracts";

export const happyEffect: EffectDefinition = {
  id: "happy",
  name: "Happy",
  triggerPhrase: "exaggerated smile",
  description: "An exaggerated animated grin that tracks your mouth",
  enabled: true,
  durationMs: 3000,
  visual: "happy",
  audioCue: "happy",
  overlayTitle: "THAT SMILE!",
  tracking: { face: true }
};
