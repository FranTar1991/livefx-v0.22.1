import type { EffectDefinition } from "../../shared/contracts";

export const dramaticSilenceEffect: EffectDefinition = {
  id: "dramatic-silence",
  name: "Silencio dramático",
  triggerPhrase: "manual",
  description: "A dramatic pause with a quiet suspense tone",
  enabled: true,
  durationMs: 4000,
  visual: "dramatic-silence",
  audioCue: "suspense",
  overlayTitle: "...SILENCE..."
};
