import type { EffectDefinition } from "../../shared/contracts";

export const thumbsDownEffect: EffectDefinition = {
  id: "thumbs-down",
  name: "Thumbs Down",
  triggerPhrase: "thumbs-down gesture",
  description: "A short negative reaction to a thumbs-down",
  enabled: true,
  durationMs: 2400,
  visual: "thumbs-down",
  audioCue: "thumbs-down",
  overlayTitle: "NOPE!"
};
