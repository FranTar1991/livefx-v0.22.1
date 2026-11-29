import React from "react";
import type { DemonFacePose, DemonFeaturePoint } from "../../renderer/services/demon-face-tracker";

interface PixelFeature {
  left: number;
  top: number;
  width: number;
}

export interface DemonFaceOverlayProps {
  features: {
    leftEye: PixelFeature;
    rightEye: PixelFeature;
    leftHorn: PixelFeature;
    rightHorn: PixelFeature;
  } | null;
  active: boolean;
}

export function mapDemonFeature(
  feature: DemonFeaturePoint,
  video: HTMLVideoElement,
  zoom: number
): PixelFeature {
  const bounds = video.getBoundingClientRect();
  const layoutWidth = video.clientWidth || bounds.width;
  const layoutHeight = video.clientHeight || bounds.height;
  const sourceWidth = video.videoWidth || 16;
  const sourceHeight = video.videoHeight || 9;
  const fit = Math.max(layoutWidth / sourceWidth, layoutHeight / sourceHeight);
  const displayedWidth = sourceWidth * fit * zoom;
  const displayedHeight = sourceHeight * fit * zoom;
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  const offsetX = centerX - displayedWidth / 2;
  const offsetY = centerY - displayedHeight / 2;
  return {
    left: offsetX + feature.x * displayedWidth,
    top: offsetY + feature.y * displayedHeight,
    width: feature.width * displayedWidth
  };
}

function Eye({ point }: { point: PixelFeature }) {
  return <span className="demon-eye" style={{ left: point.left, top: point.top, width: point.width, height: Math.max(5, point.width * 0.42) }} />;
}

function Horn({ point, side }: { point: PixelFeature; side: "left" | "right" }) {
  return <span className={`demon-horn ${side}`} style={{ left: point.left, top: point.top, width: point.width, height: point.width * 1.35 }} />;
}

export function DemonFaceOverlay({ features, active }: DemonFaceOverlayProps) {
  if (!active || !features) return null;
  return <div className="demon-face-overlay" aria-label="Demon face transformation">
    <Eye point={features.leftEye} />
    <Eye point={features.rightEye} />
    <Horn point={features.leftHorn} side="left" />
    <Horn point={features.rightHorn} side="right" />
  </div>;
}
