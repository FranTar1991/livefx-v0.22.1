import React from "react";

export interface FacialOverlayPoint {
  left: number;
  top: number;
  width: number;
}

export interface FacialReactionFeatures {
  leftEye: FacialOverlayPoint;
  rightEye: FacialOverlayPoint;
  mouth: FacialOverlayPoint;
}

interface FacialReactionOverlayProps {
  features: FacialReactionFeatures | null;
  happy: boolean;
  sad: boolean;
}

function CryingEye({ point, side }: { point: FacialOverlayPoint; side: "left" | "right" }) {
  const width = Math.max(28, point.width * 1.8);
  return <>
    <span className={`facial-crying-eye ${side}`} style={{ left: point.left, top: point.top, width, height: width * 0.86 }}>
      <span className="facial-crying-iris" />
      <span className="facial-crying-pupil" />
      <span className="facial-crying-highlight" />
      <span className="facial-crying-lash" />
    </span>
    <span className={`facial-tear ${side} one`} style={{ left: point.left - width * 0.19, top: point.top + width * 0.31 }} />
    <span className={`facial-tear ${side} two`} style={{ left: point.left + width * 0.18, top: point.top + width * 0.36 }} />
  </>;
}

export function FacialReactionOverlay({ features, happy, sad }: FacialReactionOverlayProps) {
  if (!features || (!happy && !sad)) return null;
  return <div className="facial-reaction-overlay" aria-label={happy ? "Exaggerated happy smile effect" : "Oversized crying eyes effect"}>
    {happy && <svg
      className="facial-big-smile"
      viewBox="0 0 320 164"
      role="img"
      aria-label="Big cartoon smile"
      style={{ left: features.mouth.left, top: features.mouth.top, width: Math.max(86, features.mouth.width * 1.9), height: Math.max(44, features.mouth.width * 0.98) }}
    >
      <defs>
        <linearGradient id="smile-teeth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff"/><stop offset="1" stopColor="#c8e8ed"/>
        </linearGradient>
        <linearGradient id="smile-lip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff758b"/><stop offset="1" stopColor="#b51d48"/>
        </linearGradient>
      </defs>
      <path d="M12 17 C74 48 246 48 308 17 C295 118 244 158 160 160 C76 158 25 118 12 17Z" fill="#3b0815" stroke="#7e1730" strokeWidth="8" />
      <path d="M24 22 C84 54 236 54 296 22 C280 69 238 88 160 91 C82 88 40 69 24 22Z" fill="url(#smile-teeth)" stroke="#fff" strokeWidth="4" />
      <path d="M42 105 C94 128 226 128 278 105 C250 144 207 151 160 151 C113 151 70 144 42 105Z" fill="url(#smile-lip)" opacity=".92" />
      <path d="M40 27 Q160 77 280 27" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".7" />
    </svg>}
    {sad && <>
      <CryingEye point={features.leftEye} side="left" />
      <CryingEye point={features.rightEye} side="right" />
      <span className="facial-sad-vignette" />
    </>}
  </div>;
}
