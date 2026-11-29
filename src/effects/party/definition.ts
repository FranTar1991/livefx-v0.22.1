import type { EffectDefinition } from "../../shared/contracts";

export const partyEffect: EffectDefinition = {
  id: "party",
  name: "Fiesta",
  triggerPhrase: "manual",
  description: "Disco lights and party rhythm",
  enabled: true,
  durationMs: 5200,
  visual: "party",
  audioCue: "party",
  overlayTitle: "¡QUE EMPIECE LA FIESTA!"
};
