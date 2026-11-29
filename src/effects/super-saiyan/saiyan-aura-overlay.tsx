import React, { useEffect, useRef } from "react";

type ConfidenceMask = {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
};

type ImageSegmenterResult = {
  confidenceMasks?: ConfidenceMask[];
  close?(): void;
};

type ImageSegmenterInstance = {
  segmentForVideo(
    videoFrame: HTMLCanvasElement,
    timestamp: number,
    callback: (result: ImageSegmenterResult) => void
  ): void;
  getLabels(): string[];
  close(): void;
};

type VisionModule = {
  FilesetResolver: { forVisionTasks(wasmPath: string): Promise<unknown> };
  ImageSegmenter: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<ImageSegmenterInstance>;
  };
};

interface KiParticle {
  x: number;
  y: number;
  speed: number;
  drift: number;
  size: number;
  phase: number;
  alpha: number;
}

export interface SaiyanAuraOverlayProps {
  active: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  getZoom: () => number;
  mirrorOutput: boolean;
  getFaceExclusion?: () => { left: number; top: number; radius: number } | null;
}

const VISION_VERSION = "0.10.21";
const VISION_MODULE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const SELFIE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const SEGMENT_INTERVAL_MS = 120;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothStep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createKiParticles(width: number, height: number, count = 30): KiParticle[] {
  return Array.from({ length: count }, (_, index) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    speed: 65 + Math.random() * 145,
    drift: (Math.random() - 0.5) * 28,
    size: 1.6 + Math.random() * 3.4,
    phase: index * 0.71,
    alpha: 0.5 + Math.random() * 0.5
  }));
}

/** Draws a sharp, angular zigzag lightning bolt extending outward from the aura. */
function drawAngularZigzagLightning(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  seed: number
): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineJoin = "miter";
  ctx.lineCap = "butt";

  const dx = endX - startX;
  const dy = endY - startY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const segments = 7;
  const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const sign = i % 2 === 0 ? 1 : -1;
    const mag = 16 + Math.abs(Math.sin(seed * 7.3 + i * 3.1)) * 24;
    points.push({
      x: startX + dx * t + nx * sign * mag,
      y: startY + dy * t + ny * sign * mag
    });
  }
  points.push({ x: endX, y: endY });

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x, points[i].y);
  }

  // Outer electric blue glow
  ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
  ctx.lineWidth = 9.5;
  ctx.stroke();

  // Sharp cyan-white core
  ctx.strokeStyle = "rgba(240, 249, 255, 0.98)";
  ctx.lineWidth = 3.0;
  ctx.stroke();

  // Angular outward fork
  const forkIdx = 3;
  const forkStart = points[forkIdx];
  const forkMidX = forkStart.x + nx * (Math.sin(seed * 5.2) >= 0 ? 22 : -22) + dx * 0.1;
  const forkMidY = forkStart.y + ny * (Math.sin(seed * 5.2) >= 0 ? 22 : -22) - 18;
  const forkEndX = forkMidX + nx * (Math.sin(seed * 5.2) >= 0 ? 24 : -24);
  const forkEndY = forkMidY - 22;

  ctx.beginPath();
  ctx.moveTo(forkStart.x, forkStart.y);
  ctx.lineTo(forkMidX, forkMidY);
  ctx.lineTo(forkEndX, forkEndY);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.6)";
  ctx.lineWidth = 6.0;
  ctx.stroke();
  ctx.strokeStyle = "rgba(224, 242, 254, 0.95)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders an external Super Saiyan energy shell strictly OUTSIDE the presenter's
 * body silhouette: (Expanded Body Mask) - (Original Body Mask), plus angular
 * blue-white zigzag lightning bolts outside the body and face.
 */
export function SaiyanAuraOverlay({
  active,
  videoRef,
  getZoom,
  mirrorOutput,
  getFaceExclusion
}: SaiyanAuraOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const getZoomRef = useRef(getZoom);
  const getFaceExclusionRef = useRef(getFaceExclusion);
  getZoomRef.current = getZoom;
  getFaceExclusionRef.current = getFaceExclusion;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!active || !canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;
    let segmenter: ImageSegmenterInstance | null = null;
    let segmentInFlight = false;
    let lastSegmentAt = 0;
    let lastVideoTime = -1;
    let lastDrawAt = 0;
    let maskReady = false;
    let maskCenterX = 0.5;
    let maskCenterY = 0.58;
    let smoothedConfidence: Float32Array | null = null;
    let personImageData: ImageData | null = null;
    let particles: KiParticle[] = [];

    const maskCanvas = document.createElement("canvas");
    const maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
    const expandedMaskCanvas = document.createElement("canvas");
    const expandedMaskContext = expandedMaskCanvas.getContext("2d", { alpha: true });
    const inferenceCanvas = document.createElement("canvas");
    const inferenceContext = inferenceCanvas.getContext("2d", { willReadFrequently: true });
    const lightningCanvas = document.createElement("canvas");
    const lightningContext = lightningCanvas.getContext("2d", { alpha: true });

    const acceptSegmentation = (result: ImageSegmenterResult, personMaskIndex: number) => {
      if (disposed) {
        result.close?.();
        return;
      }
      try {
        const masks = result.confidenceMasks;
        const personMask = masks?.[personMaskIndex] ?? masks?.[1] ?? masks?.[0];
        if (!personMask || personMask.width < 1 || personMask.height < 1 || !maskContext || !expandedMaskContext) return;

        if (maskCanvas.width !== personMask.width || maskCanvas.height !== personMask.height) {
          maskCanvas.width = personMask.width;
          maskCanvas.height = personMask.height;
          expandedMaskCanvas.width = personMask.width;
          expandedMaskCanvas.height = personMask.height;
          personImageData = maskContext.createImageData(personMask.width, personMask.height);
          smoothedConfidence = new Float32Array(personMask.width * personMask.height);
        }

        const confidence = personMask.getAsFloat32Array();
        const personPixels = personImageData!.data;
        const smoothed = smoothedConfidence!;
        const w = personMask.width;
        const h = personMask.height;
        const pixelCount = Math.min(confidence.length, w * h);

        let sumX = 0;
        let sumY = 0;
        let weightSum = 0;

        for (let index = 0; index < pixelCount; index += 1) {
          const raw = confidence[index];
          const prev = smoothed[index];
          const next = raw > prev ? prev * 0.28 + raw * 0.72 : prev * 0.62 + raw * 0.38;
          smoothed[index] = next;
          // Complete solid body mask (face, hair, neck, shoulders, chest, arms, hands)
          const alphaFloat = smoothStep(0.14, 0.36, next);
          const alpha = Math.round(alphaFloat * 255);
          const offset = index * 4;
          personPixels[offset] = 255;
          personPixels[offset + 1] = 255;
          personPixels[offset + 2] = 255;
          personPixels[offset + 3] = alpha;

          if (alphaFloat > 0.5) {
            const x = index % w;
            const y = Math.floor(index / w);
            sumX += x * alphaFloat;
            sumY += y * alphaFloat;
            weightSum += alphaFloat;
          }
        }
        maskContext.putImageData(personImageData!, 0, 0);

        // Expand the body mask outward (once per segmentation frame) to form the external aura shell
        expandedMaskContext.clearRect(0, 0, w, h);
        expandedMaskContext.save();
        expandedMaskContext.filter = "blur(18px)";
        expandedMaskContext.drawImage(maskCanvas, 0, 0);
        expandedMaskContext.drawImage(maskCanvas, 0, 0);
        expandedMaskContext.restore();

        if (weightSum > 20) {
          const normX = sumX / (weightSum * w);
          const normY = sumY / (weightSum * h);
          const mappedX = mirrorOutput ? 1 - normX : normX;
          maskCenterX = maskCenterX * 0.75 + mappedX * 0.25;
          maskCenterY = maskCenterY * 0.75 + normY * 0.25;
        }
        maskReady = true;
      } finally {
        segmentInFlight = false;
        result.close?.();
      }
    };

    void (async () => {
      try {
        const moduleUrl: string = VISION_MODULE_URL;
        const vision = await import(/* @vite-ignore */ moduleUrl) as VisionModule;
        if (disposed) return;
        const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_URL);
        if (disposed) return;
        segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: SELFIE_MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          outputCategoryMask: false,
          outputConfidenceMasks: true
        });
        if (disposed) {
          segmenter.close();
          segmenter = null;
          return;
        }
        const labels = segmenter.getLabels().map(l => l.toLowerCase());
        const foundIdx = labels.findIndex(l => l.includes("person"));
        const personMaskIndex = foundIdx >= 0 ? foundIdx : 1;

        const render = (now: number) => {
          if (disposed) return;
          const video = videoRef.current;

          if (
            video &&
            video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            video.videoWidth > 0 &&
            video.videoHeight > 0 &&
            !segmentInFlight &&
            video.currentTime !== lastVideoTime &&
            now - lastSegmentAt >= SEGMENT_INTERVAL_MS &&
            inferenceContext
          ) {
            lastVideoTime = video.currentTime;
            lastSegmentAt = now;
            segmentInFlight = true;
            const targetW = Math.min(240, video.videoWidth);
            const targetH = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * targetW));
            if (inferenceCanvas.width !== targetW || inferenceCanvas.height !== targetH) {
              inferenceCanvas.width = targetW;
              inferenceCanvas.height = targetH;
            }
            inferenceContext.drawImage(video, 0, 0, targetW, targetH);
            segmenter!.segmentForVideo(inferenceCanvas, now, result => acceptSegmentation(result, personMaskIndex));
          }

          if (now - lastDrawAt < 30) {
            rafId = window.requestAnimationFrame(render);
            return;
          }
          const elapsed = lastDrawAt ? Math.min(0.05, (now - lastDrawAt) / 1000) : 1 / 30;
          lastDrawAt = now;

          const rect = canvas.getBoundingClientRect();
          const width = Math.max(1, Math.round(rect.width));
          const height = Math.max(1, Math.round(rect.height));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          if (lightningCanvas.width !== width || lightningCanvas.height !== height) {
            lightningCanvas.width = width;
            lightningCanvas.height = height;
          }
          if (particles.length === 0 && width > 1 && height > 1) {
            particles = createKiParticles(width, height);
          }

          ctx.clearRect(0, 0, width, height);

          // Wait until the body mask is ready so aura never flashes over the body
          if (!maskReady || !video || video.videoWidth <= 0 || maskCanvas.width <= 0) {
            rafId = window.requestAnimationFrame(render);
            return;
          }

          const zoom = getZoomRef.current();
          const fit = Math.max(width / video.videoWidth, height / video.videoHeight) * zoom;
          const drawW = video.videoWidth * fit;
          const drawH = video.videoHeight * fit;
          const drawX = (width - drawW) / 2;
          const drawY = (height - drawH) / 2;

          const cx = maskCenterX * width;
          const cy = maskCenterY * height;
          const pulse = 0.92 + Math.sin(now * 0.012) * 0.08;

          // 1. Render golden flames, glow, and energy particles
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const auraGrad = ctx.createRadialGradient(
            cx, cy, width * 0.14,
            cx, cy, Math.max(width * 1.4, height * 0.9) * pulse
          );
          auraGrad.addColorStop(0, "rgba(255, 250, 195, 0.9)");
          auraGrad.addColorStop(0.45, "rgba(255, 215, 0, 0.7)");
          auraGrad.addColorStop(0.8, "rgba(255, 170, 0, 0.35)");
          auraGrad.addColorStop(1, "rgba(255, 140, 0, 0)");
          ctx.fillStyle = auraGrad;
          ctx.fillRect(0, 0, width, height);

          const pillar = ctx.createLinearGradient(0, height, 0, height * 0.04);
          pillar.addColorStop(0, "rgba(255, 215, 0, 0.7)");
          pillar.addColorStop(0.55, "rgba(255, 235, 120, 0.42)");
          pillar.addColorStop(1, "rgba(255, 215, 0, 0)");
          ctx.fillStyle = pillar;
          ctx.beginPath();
          ctx.ellipse(cx, cy + height * 0.04, width * 0.85 * pulse, height * 0.7, 0, 0, Math.PI * 2);
          ctx.fill();

          for (const p of particles) {
            p.y -= p.speed * elapsed;
            p.x += (p.drift + Math.sin(now * 0.004 + p.phase) * 18) * elapsed;
            if (p.y < -12) {
              p.y = height + Math.random() * height * 0.15;
              p.x = Math.random() * width;
            }
            if (p.x < -10) p.x = width + 10;
            if (p.x > width + 10) p.x = -10;

            const flicker = 0.65 + Math.sin(now * 0.01 + p.phase) * 0.35;
            ctx.globalAlpha = p.alpha * flicker;
            ctx.fillStyle = p.phase % 2 > 1 ? "#fffde7" : "#ffd700";
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // 2. Keep aura strictly inside Expanded Body Mask
          ctx.save();
          ctx.globalCompositeOperation = "destination-in";
          if (mirrorOutput) {
            ctx.translate(width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(expandedMaskCanvas, drawX, drawY, drawW, drawH);
          ctx.restore();

          // 3. Subtract Original Body Mask -> aura exists ONLY outside the presenter's body
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          if (mirrorOutput) {
            ctx.translate(width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(maskCanvas, drawX, drawY, drawW, drawH);
          ctx.restore();

          // Extra safety: ensure face exclusion zone is 100% clear
          const faceExcl = getFaceExclusionRef.current?.();
          if (faceExcl) {
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.beginPath();
            ctx.arc(faceExcl.left, faceExcl.top, faceExcl.radius * 1.05, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // 4. Angular zigzag blue-white lightning bolts strictly OUTSIDE the body silhouette
          if (lightningContext) {
            lightningContext.clearRect(0, 0, width, height);
            const leftEdge = clamp(cx - width * 0.3, width * 0.06, width * 0.4);
            const rightEdge = clamp(cx + width * 0.3, width * 0.6, width * 0.94);

            if (Math.sin(now * 0.029) > -0.2) {
              drawAngularZigzagLightning(
                lightningContext,
                leftEdge,
                height * (0.34 + (Math.sin(now * 0.03) + 1) * 0.1),
                leftEdge - width * 0.08,
                height * (0.76 + Math.sin(now * 0.05) * 0.08),
                now * 0.011
              );
            }
            if (Math.cos(now * 0.034) > -0.2) {
              drawAngularZigzagLightning(
                lightningContext,
                rightEdge,
                height * (0.32 + (Math.cos(now * 0.04) + 1) * 0.1),
                rightEdge + width * 0.08,
                height * (0.76 + Math.cos(now * 0.06) * 0.08),
                now * 0.014 + 4.2
              );
            }
            if (Math.sin(now * 0.045 + 1.1) > -0.1) {
              drawAngularZigzagLightning(
                lightningContext,
                leftEdge - width * 0.05,
                height * 0.54,
                leftEdge - width * 0.14,
                height * 0.88,
                now * 0.017 + 8.3
              );
            }
            if (Math.cos(now * 0.049 + 2.3) > -0.1) {
              drawAngularZigzagLightning(
                lightningContext,
                rightEdge + width * 0.05,
                height * 0.52,
                rightEdge + width * 0.14,
                height * 0.88,
                now * 0.019 + 12.7
              );
            }
            if (Math.sin(now * 0.055 + 0.5) > -0.1) {
              drawAngularZigzagLightning(
                lightningContext,
                leftEdge - width * 0.02,
                height * 0.22,
                leftEdge - width * 0.12,
                height * 0.46,
                now * 0.022 + 16.4
              );
            }
            if (Math.cos(now * 0.058 + 1.8) > -0.1) {
              drawAngularZigzagLightning(
                lightningContext,
                rightEdge + width * 0.02,
                height * 0.2,
                rightEdge + width * 0.12,
                height * 0.46,
                now * 0.024 + 20.1
              );
            }

            // Subtract body mask & face exclusion from lightning so bolts never cross body or face
            lightningContext.save();
            lightningContext.globalCompositeOperation = "destination-out";
            if (mirrorOutput) {
              lightningContext.translate(width, 0);
              lightningContext.scale(-1, 1);
            }
            lightningContext.drawImage(maskCanvas, drawX, drawY, drawW, drawH);
            lightningContext.restore();

            if (faceExcl) {
              lightningContext.save();
              lightningContext.globalCompositeOperation = "destination-out";
              lightningContext.beginPath();
              lightningContext.arc(faceExcl.left, faceExcl.top, faceExcl.radius * 1.15, 0, Math.PI * 2);
              lightningContext.fill();
              lightningContext.restore();
            }

            ctx.drawImage(lightningCanvas, 0, 0, width, height);
          }

          rafId = window.requestAnimationFrame(render);
        };

        rafId = window.requestAnimationFrame(render);
      } catch (error) {
        if (!disposed) {
          console.warn("[LiveFX] Super Saiyan aura segmentation fallback:", error);
        }
      }
    })();

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      segmenter?.close();
      segmenter = null;
    };
  }, [active, mirrorOutput, videoRef]);

  if (!active) return null;
  return <canvas ref={canvasRef} className="saiyan-aura-canvas" aria-label="Super Saiyan aura and electricity overlay" />;
}
