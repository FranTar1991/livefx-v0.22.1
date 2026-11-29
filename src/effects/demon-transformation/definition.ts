import type { EffectDefinition } from "../../shared/contracts";

export const demonTransformationEffect: EffectDefinition = {
  id: "demon-transformation",
  name: "Evil Transformation",
  triggerPhrase: "hand covering mouth",
  description: "Face-tracked horns and red eyes over an animated inferno; remains active until the Victory Sign",
  enabled: false,
  durationMs: null,
  visual: "demon",
  audioCue: "demon",
  overlayTitle: "UNLEASH THE DEMON",
  tracking: { face: true, segmentation: true },
  background: { type: "procedural" },
  voiceProfile: { pitchSemitones: -4, distortion: 0.25, presetId: "demon" }
};
