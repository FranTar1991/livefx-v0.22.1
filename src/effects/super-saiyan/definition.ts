import type { EffectDefinition } from "../../shared/contracts";

export const superSaiyanEffect: EffectDefinition = {
  id: "super-saiyan",
  name: "Super Saiyan Transformation",
  triggerPhrase: "aaaaaah (sustained yell)",
  description: "A golden energy aura activated by a sustained “aaaaaah” yell; remains active until the Victory Sign",
  enabled: true,
  durationMs: null,
  visual: "super-saiyan",
  audioCue: "super-saiyan",
  overlayTitle: "",
  tracking: { face: true, segmentation: true },
  background: { type: "procedural" },
  voiceProfile: { pitchSemitones: -1, presetId: "super-saiyan" }
};
