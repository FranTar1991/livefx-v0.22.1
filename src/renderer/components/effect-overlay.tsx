import React from "react";
import type { EffectDefinition } from "../../shared/contracts";

interface EffectOverlayProps {
  effect: EffectDefinition;
  triggerId: string;
}

const particleSymbols: Record<EffectDefinition["visual"], string[]> = {
  applause: ["👏", "✦", "●"], party: ["✦", "♫", "●", "✧"], crickets: ["·", "…", "✧"],
horror: ["╱", "✧", "●"], fire: ["🔥", "✦", "●"],
  ice: ["❄", "✧", "✦"], "dramatic-silence": ["…", "·", "…"], demon: ["🔥", "✦", "▲", "◆"],
  "super-saiyan": ["⚡", "✦", "ϟ", "★"], sad: ["💧", "⋰", "☁"],
  happy: ["☀", "✦", "☺"], "thumbs-up": ["👍", "✦", "★"], "thumbs-down": ["👎", "✕", "·"]
};

export function EffectOverlay({ effect, triggerId }: EffectOverlayProps) {
  const symbols = particleSymbols[effect.visual];
  const faceReaction = effect.visual === "happy" || effect.visual === "sad";
  return <div key={triggerId} className={`effect-overlay effect-${effect.visual}`} aria-label={`${effect.name} effect`}>
    {!faceReaction && effect.overlayTitle && <div className="effect-overlay-title">{effect.overlayTitle}</div>}
    {!faceReaction && <div className="effect-particles">
      {Array.from({ length: 24 }, (_, index) => <span
        key={`${triggerId}-${index}`}
        style={{ left: `${(index * 41) % 96 + 2}%`, animationDelay: `${-(index % 8) * 0.13}s` }}
      >{symbols[index % symbols.length]}</span>)}
    </div>}
    {effect.visual === "party" && <div className="party-beams" />}
    {effect.visual === "horror" && <div className="horror-vignette" />}
    {effect.visual === "fire" && <div className="fire-glow" />}
    {effect.visual === "ice" && <div className="ice-frost" />}
    {effect.visual === "demon" && <div className="demon-hellscape" />}
    {effect.visual === "super-saiyan" && <div className="super-saiyan-aura" />}
  </div>;
}
