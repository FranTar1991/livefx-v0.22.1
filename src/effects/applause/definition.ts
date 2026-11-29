import type { EffectDefinition } from "../../shared/contracts";

export const applauseEffect: EffectDefinition = {
  id: "applause",
  name: "Applause",
  triggerPhrase: "hand clap",
  description: "A sharp clap triggers a short celebratory burst",
  enabled: true,
  durationMs: 2600,
  visual: "applause",
  audioCue: "clap",
  overlayTitle: "APPLAUSE!"
};
