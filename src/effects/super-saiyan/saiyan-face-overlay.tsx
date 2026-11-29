import React from "react";
import type { SaiyanHairCalibration } from "../../shared/contracts";
import type { PixelFeature } from "../demon-transformation/demon-face-overlay";

const SAIYAN_HAIR_URL = new URL("./assets/saiyan-hair.png", import.meta.url).href;

export interface SaiyanFaceOverlayProps {
  features: {
    leftEye: PixelFeature;
    rightEye: PixelFeature;
    headTop: PixelFeature;
    hairAnchor: PixelFeature;
    leftBrow?: PixelFeature;
    rightBrow?: PixelFeature;
    rotation?: { pitch: number; yaw: number; roll: number };
    eyeContours?: {
      left: Array<{ left: number; top: number }>;
      right: Array<{ left: number; top: number }>;
      leftIrisRadius: number;
      rightIrisRadius: number;
    };
  } | null;
  calibration: SaiyanHairCalibration;
  active: boolean;
}

/**
 * Renders the Super Saiyan hair anchored to the true forehead/temple hairline,
 * plus the eyelid-clipped turquoise iris filter and golden eyebrows.
 */
export function SaiyanFaceOverlay({ features, calibration, active }: SaiyanFaceOverlayProps) {
  if (!active || !features) return null;

  const rollDeg = ((features.rotation?.roll ?? 0) * 180) / Math.PI;
  const yawDeg = ((features.rotation?.yaw ?? 0) * 180) / Math.PI;
  const pitchDeg = ((features.rotation?.pitch ?? 0) * 180) / Math.PI;
  // Base width is proportional to actual temple-to-temple head width (~2.6x)
  const hairWidth = Math.max(120, features.hairAnchor.width * 2.6) * calibration.scale;
  const yawShiftX = (features.rotation?.yaw ?? 0) * hairWidth * 0.08;
  const hairLeft = features.hairAnchor.left + yawShiftX + hairWidth * calibration.offsetX;
  const hairTop = features.hairAnchor.top + hairWidth * calibration.offsetY;
  const depthPx = Math.round(calibration.depth * 180);
  const totalRollDeg = rollDeg + calibration.rotationDeg;
  const leftPoints = features.eyeContours?.left.map(p => `${p.left},${p.top}`).join(" ");
  const rightPoints = features.eyeContours?.right.map(p => `${p.left},${p.top}`).join(" ");
  const leftR = Math.max(4, features.eyeContours?.leftIrisRadius ?? features.leftEye.width * 0.18);
  const rightR = Math.max(4, features.eyeContours?.rightIrisRadius ?? features.rightEye.width * 0.18);

  return (
    <div className="saiyan-face-overlay" aria-label="Super Saiyan hair, iris, and eyebrow filter">
      <img
        className="saiyan-hair"
        src={SAIYAN_HAIR_URL}
        alt=""
        style={{
          left: hairLeft,
          top: hairTop,
          width: hairWidth,
          transformOrigin: "50% 70%",
          transform: `translate(-50%, -70%) perspective(700px) translateZ(${depthPx}px) rotateZ(${totalRollDeg}deg) rotateY(${yawDeg}deg) rotateX(${pitchDeg}deg) scaleY(1.16)`
        }}
      />
      {leftPoints && rightPoints && (
        <>
          <svg className="saiyan-eye-filter-svg" aria-hidden="true">
            <defs>
              <clipPath id="saiyanLeftEyeClip">
                <polygon points={leftPoints} />
              </clipPath>
              <clipPath id="saiyanRightEyeClip">
                <polygon points={rightPoints} />
              </clipPath>
              <radialGradient id="saiyanTurquoiseIris" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#000000" stopOpacity="0" />
                <stop offset="34%" stopColor="#000000" stopOpacity="0" />
                <stop offset="42%" stopColor="#2dd4bf" stopOpacity="0.72" />
                <stop offset="76%" stopColor="#0d9488" stopOpacity="0.65" />
                <stop offset="94%" stopColor="#0f766e" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#0f766e" stopOpacity="0" />
              </radialGradient>
            </defs>
            <g clipPath="url(#saiyanLeftEyeClip)">
              <circle cx={features.leftEye.left} cy={features.leftEye.top} r={leftR} fill="url(#saiyanTurquoiseIris)" />
            </g>
            <g clipPath="url(#saiyanRightEyeClip)">
              <circle cx={features.rightEye.left} cy={features.rightEye.top} r={rightR} fill="url(#saiyanTurquoiseIris)" />
            </g>
          </svg>
          <svg
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
            aria-hidden="true"
          >
            <g clipPath="url(#saiyanLeftEyeClip)">
              <polygon
                points={`${features.leftEye.left - leftR * 0.68},${features.leftEye.top - leftR * 0.58} ${features.leftEye.left - leftR * 0.08},${features.leftEye.top - leftR * 0.62} ${features.leftEye.left - leftR * 0.36},${features.leftEye.top - leftR * 0.02}`}
                fill="#ffffff"
                fillOpacity="0.9"
              />
            </g>
            <g clipPath="url(#saiyanRightEyeClip)">
              <polygon
                points={`${features.rightEye.left - rightR * 0.68},${features.rightEye.top - rightR * 0.58} ${features.rightEye.left - rightR * 0.08},${features.rightEye.top - rightR * 0.62} ${features.rightEye.left - rightR * 0.36},${features.rightEye.top - rightR * 0.02}`}
                fill="#ffffff"
                fillOpacity="0.9"
              />
            </g>
          </svg>
        </>
      )}
      {features.leftBrow && (
        <svg
          className="saiyan-eyebrow"
          viewBox="0 0 100 32"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            left: features.leftBrow.left,
            top: features.leftBrow.top + 2,
            width: features.leftBrow.width * 0.96,
            height: Math.max(10, features.leftBrow.width * 0.24),
            transform: `translate(-50%, -50%) rotate(${rollDeg}deg)`
          }}
        >
          <defs>
            <linearGradient id="saiyanBrowGradLeft" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,215,0,0)" />
              <stop offset="20%" stopColor="rgba(255,215,0,0.75)" />
              <stop offset="50%" stopColor="rgba(250,204,21,0.84)" />
              <stop offset="80%" stopColor="rgba(255,215,0,0.75)" />
              <stop offset="100%" stopColor="rgba(255,215,0,0)" />
            </linearGradient>
          </defs>
          <path
            d="M 4 24 Q 50 4 96 22"
            fill="none"
            stroke="url(#saiyanBrowGradLeft)"
            strokeWidth="10"
            strokeLinecap="round"
          />
        </svg>
      )}
      {features.rightBrow && (
        <svg
          className="saiyan-eyebrow"
          viewBox="0 0 100 32"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            left: features.rightBrow.left,
            top: features.rightBrow.top + 2,
            width: features.rightBrow.width * 0.96,
            height: Math.max(10, features.rightBrow.width * 0.24),
            transform: `translate(-50%, -50%) rotate(${rollDeg}deg)`
          }}
        >
          <defs>
            <linearGradient id="saiyanBrowGradRight" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,215,0,0)" />
              <stop offset="20%" stopColor="rgba(255,215,0,0.75)" />
              <stop offset="50%" stopColor="rgba(250,204,21,0.84)" />
              <stop offset="80%" stopColor="rgba(255,215,0,0.75)" />
              <stop offset="100%" stopColor="rgba(255,215,0,0)" />
            </linearGradient>
          </defs>
          <path
            d="M 4 22 Q 50 4 96 24"
            fill="none"
            stroke="url(#saiyanBrowGradRight)"
            strokeWidth="10"
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
}
