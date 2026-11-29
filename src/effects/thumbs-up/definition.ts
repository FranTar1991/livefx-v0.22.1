import type { EffectDefinition } from "../../shared/contracts";

export const thumbsUpEffect: EffectDefinition = {
  id: "thumbs-up",
  name: "Thumbs Up",
  triggerPhrase: "thumbs-up gesture",
  description: "A short positive reaction to a thumbs-up",
  enabled: true,
  durationMs: 2400,
  visual: "thumbs-up",
  audioCue: "thumbs-up",
  overlayTitle: "NICE ONE!"
};
