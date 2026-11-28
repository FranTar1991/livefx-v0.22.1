import type { EffectDefinition, EffectId } from "../../shared/contracts";

/** Single source of truth for effect presentation, duration, and mandatory sound. */
export class EffectRegistry {
  private readonly definitions: EffectDefinition[] = [
    { id: "applause", name: "Applause", triggerPhrase: "hand clap", description: "A sharp clap triggers a short celebratory burst", enabled: true, durationMs: 2600, visual: "applause", audioCue: "clap", overlayTitle: "APPLAUSE!" },
    { id: "party", name: "Fiesta", triggerPhrase: "manual", description: "Disco lights and party rhythm", enabled: true, durationMs: 5200, visual: "party", audioCue: "party", overlayTitle: "¡QUE EMPIECE LA FIESTA!" },
    { id: "crickets", name: "Qué aburrido", triggerPhrase: "manual", description: "Awkward silence and cricket chirps", enabled: true, durationMs: 4200, visual: "crickets", audioCue: "crickets", overlayTitle: "...CRICKETS..." },
    { id: "horror", name: "Qué miedo", triggerPhrase: "manual", description: "Dark horror atmosphere and sting", enabled: true, durationMs: 5000, visual: "horror", audioCue: "horror", overlayTitle: "DON'T LOOK BEHIND YOU" },
    { id: "fire", name: "Fuego", triggerPhrase: "manual", description: "Flames and a rising fire sound", enabled: true, durationMs: 5000, visual: "fire", audioCue: "fire", overlayTitle: "ON FIRE!" },
    { id: "ice", name: "Frío, frío", triggerPhrase: "manual", description: "Frost burst and icy tones", enabled: true, durationMs: 5000, visual: "ice", audioCue: "ice", overlayTitle: "ICE COLD!" },
    { id: "dramatic-silence", name: "Silencio dramático", triggerPhrase: "manual", description: "A dramatic pause with a quiet suspense tone", enabled: true, durationMs: 4000, visual: "dramatic-silence", audioCue: "suspense", overlayTitle: "...SILENCE..." },
    { id: "demon-transformation", name: "Evil Transformation", triggerPhrase: "evil laugh", description: "Face-tracked horns and red eyes over an animated inferno; remains active until the Victory Sign", enabled: true, durationMs: null, visual: "demon", audioCue: "demon", overlayTitle: "UNLEASH THE DEMON" },
    { id: "super-saiyan", name: "Super Saiyan Transformation", triggerPhrase: "sustained yell", description: "A golden energy aura activated by a long powerful yell; remains active until the Victory Sign", enabled: true, durationMs: null, visual: "super-saiyan", audioCue: "super-saiyan", overlayTitle: "SUPER SAIYAN!" },
    { id: "sad", name: "Sad", triggerPhrase: "sad facial expression", description: "Oversized animated crying eyes with a short melancholic music bed", enabled: true, durationMs: 3000, visual: "sad", audioCue: "sad", overlayTitle: "WHY SO SAD?" },
    { id: "happy", name: "Happy", triggerPhrase: "exaggerated smile", description: "An exaggerated animated grin that tracks your mouth", enabled: true, durationMs: 3000, visual: "happy", audioCue: "happy", overlayTitle: "THAT SMILE!" },
    { id: "thumbs-up", name: "Thumbs Up", triggerPhrase: "thumbs-up gesture", description: "A short positive reaction to a thumbs-up", enabled: true, durationMs: 2400, visual: "thumbs-up", audioCue: "thumbs-up", overlayTitle: "NICE ONE!" }
  ];

  list(): EffectDefinition[] { return this.definitions.map(item => ({ ...item })); }
  get(id: EffectId): EffectDefinition | undefined { return this.definitions.find(item => item.id === id); }
}
