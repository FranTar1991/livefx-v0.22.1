import type { EffectDefinition } from "../../shared/contracts";

export const iceEffect: EffectDefinition = {
  id: "ice",
  name: "Frío, frío",
  triggerPhrase: "manual",
  description: "Frost burst and icy tones",
  enabled: true,
  durationMs: 5000,
  visual: "ice",
  audioCue: "ice",
  overlayTitle: "ICE COLD!"
};
