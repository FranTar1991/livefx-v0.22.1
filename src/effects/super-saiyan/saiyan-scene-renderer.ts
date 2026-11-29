/**
 * Replaces the camera background with a Dragon Ball-inspired rocky battlefield,
 * golden-white ki aura, electric lightning arcs, and golden rim lighting
 * around the segmented person cutout.
 */
export type SaiyanSceneStatus = "loading" | "ready" | "error";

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

type KiParticle = {
  x: number;
  y: number;
  speed: number;
  drift: number;
  size: number;
  phase: number;
  alpha: number;
};

const VISION_VERSION = "0.10.21";
const VISION_MODULE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const MULTICLASS_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const SAIYAN_BACKGROUND_URL = new URL("./assets/saiyan-arena.png", import.meta.url).href;
const SEGMENT_INTERVAL_MS = 120;
const MAX_RENDER_DPR = 1;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothStep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createKiParticles(width: number, height: number, count = 24): KiParticle[] {
  return Array.from({ length: count }, (_, index) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    speed: 65 + Math.random() * 145,
    drift: (Math.random() - 0.5) * 28,
    size: 1.5 + Math.random() * 3.8,
    phase: index * 0.71,
    alpha: 0.45 + Math.random() * 0.5
  }));
}

function drawBranchingLightning(
  context: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  seed: number
): void {
  context.save();
  context.globalCompositeOperation = "lighter";
  context.beginPath();
  context.moveTo(startX, startY);
  const segments = 6;
  let branchX = startX;
  let branchY = startY;
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const jitter = Math.sin(seed * 13.7 + i * 4.3) * 26;
    const px = startX + (endX - startX) * t + jitter;
    const py = startY + (endY - startY) * t;
    context.lineTo(px, py);
    if (i === 3) { branchX = px; branchY = py; }
  }
  context.lineTo(endX, endY);
  // Outer golden glow stroke (fast replacement for expensive shadowBlur)
  context.strokeStyle = "rgba(255, 200, 0, 0.34)";
  context.lineWidth = 6.5;
  context.stroke();
  // Inner crisp golden-white bolt
  context.strokeStyle = "rgba(255, 248, 195, 0.92)";
  context.lineWidth = 2.0;
  context.stroke();

  // Short branch fork
  context.strokeStyle = "rgba(255, 253, 231, 0.8)";
  context.lineWidth = 1.2;
  context.beginPath();
  context.moveTo(branchX, branchY);
  context.lineTo(branchX + Math.sin(seed * 9.1) * 34, branchY - 28);
  context.stroke();
  context.restore();
}

function drawKiAuraColumn(context: CanvasRenderingContext2D, width: number, height: number, time: number): void {
  context.save();
  context.globalCompositeOperation = "lighter";
  const pulse = 0.9 + Math.sin(time * 0.012) * 0.1;
  // Layer 1 (Core Glow): large golden volumetric aura enveloping the full body
  const grad = context.createRadialGradient(
    width * 0.5, height * 0.62, width * 0.08,
    width * 0.5, height * 0.58, Math.max(width * 1.15, height * 0.72) * pulse
  );
  grad.addColorStop(0, "rgba(255, 250, 200, 0.68)");
  grad.addColorStop(0.4, "rgba(255, 215, 0, 0.45)");
  grad.addColorStop(0.75, "rgba(255, 175, 0, 0.22)");
  grad.addColorStop(1, "rgba(255, 140, 0, 0)");
  context.fillStyle = grad;
  context.fillRect(0, 0, width, height);

  // Rising vertical ki flame pillar behind torso, arms & shoulders
  const pillar = context.createLinearGradient(0, height, 0, height * 0.08);
  pillar.addColorStop(0, "rgba(255, 215, 0, 0.38)");
  pillar.addColorStop(0.55, "rgba(255, 235, 120, 0.22)");
  pillar.addColorStop(1, "rgba(255, 215, 0, 0)");
  context.fillStyle = pillar;
  context.beginPath();
  context.ellipse(width * 0.5, height * 0.62, width * 0.62 * pulse, height * 0.56, 0, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawSaiyanEnvironment(
  context: CanvasRenderingContext2D,
  backgroundImage: HTMLImageElement,
  width: number,
  height: number,
  time: number,
  particles: KiParticle[],
  previousFrameAt: number
): void {
  const elapsed = previousFrameAt ? clamp((time - previousFrameAt) / 1000, 0, 0.05) : 1 / 30;
  for (const p of particles) {
    p.y -= p.speed * elapsed;
    p.x += (p.drift + Math.sin(time * 0.004 + p.phase) * 18) * elapsed;
    if (p.y < -12) {
      p.y = height + Math.random() * height * 0.15;
      p.x = Math.random() * width;
    }
    if (p.x < -10) p.x = width + 10;
    if (p.x > width + 10) p.x = -10;
  }

  const tremorX = Math.sin(time * 0.045) * 1.4;
  const tremorY = Math.cos(time * 0.055) * 1.4;
  const coverScale = Math.max(width / backgroundImage.width, height / backgroundImage.height) * 1.03;
  const imageWidth = backgroundImage.width * coverScale;
  const imageHeight = backgroundImage.height * coverScale;

  context.clearRect(0, 0, width, height);
  context.drawImage(
    backgroundImage,
    (width - imageWidth) / 2 + tremorX,
    (height - imageHeight) / 2 + tremorY,
    imageWidth,
    imageHeight
  );

  // Secondary Ambient Light: weak desaturated cool blue overcast tint
  context.fillStyle = "rgba(42, 68, 98, 0.22)";
  context.fillRect(0, 0, width, height);

  drawKiAuraColumn(context, width, height, time);

  // Layer 3 (Particles): upward-drifting golden embers, sparks, and dust motes
  context.save();
  context.globalCompositeOperation = "lighter";
  for (const p of particles) {
    const flicker = 0.65 + Math.sin(time * 0.01 + p.phase) * 0.35;
    context.globalAlpha = p.alpha * flicker;
    context.fillStyle = p.phase % 2 > 1 ? "#fffde7" : "#ffd700";
    context.beginPath();
    context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  // Layer 2 (Lightning): multiple branching golden lightning bolts around torso, shoulders, and hair
  if (Math.sin(time * 0.025) > -0.25) {
    drawBranchingLightning(
      context,
      width * 0.22,
      height * (0.28 + (Math.sin(time * 0.03) + 1) * 0.14),
      width * (0.34 + Math.cos(time * 0.09) * 0.12),
      height * (0.68 + Math.sin(time * 0.05) * 0.1),
      time * 0.01
    );
  }
  if (Math.cos(time * 0.031) > -0.2) {
    drawBranchingLightning(
      context,
      width * 0.78,
      height * (0.24 + (Math.cos(time * 0.04) + 1) * 0.14),
      width * (0.64 + Math.sin(time * 0.08) * 0.12),
      height * (0.66 + Math.cos(time * 0.06) * 0.1),
      time * 0.013 + 4.2
    );
  }
  if (Math.sin(time * 0.047 + 1.4) > 0.05) {
    drawBranchingLightning(
      context,
      width * (0.28 + Math.sin(time * 0.05) * 0.08),
      height * 0.14,
      width * (0.16 + Math.cos(time * 0.07) * 0.07),
      height * 0.44,
      time * 0.019 + 8.7
    );
  }
}

export async function startSaiyanSceneRenderer(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  getZoom: () => number,
  onStatus: (status: SaiyanSceneStatus, message?: string) => void,
  mirrorOutput = true,
  getArmProtectionPoints?: () => Array<{ x: number; y: number; radius: number }>
): Promise<() => void> {
  let disposed = false;
  let frameHandle = 0;
  let segmenter: ImageSegmenterInstance | null = null;
  let segmentInFlight = false;
  let lastSegmentAt = 0;
  let lastVideoTime = -1;
  let lastRenderAt = 0;
  let isReady = false;
  let failed = false;
  let maskCanvas: HTMLCanvasElement | null = null;
  let maskContext: CanvasRenderingContext2D | null = null;
  let personImageData: ImageData | null = null;
  let smoothedConfidence: Float32Array | null = null;
  let hairMaskCanvas: HTMLCanvasElement | null = null;
  let hairMaskContext: CanvasRenderingContext2D | null = null;
  let hairImageData: ImageData | null = null;
  let inferenceCanvas: HTMLCanvasElement | null = null;
  let inferenceContext: CanvasRenderingContext2D | null = null;
  let personCanvas: HTMLCanvasElement | null = null;
  let personContext: CanvasRenderingContext2D | null = null;
  let particles: KiParticle[] = [];

  const stop = () => {
    if (disposed) return;
    disposed = true;
    if (frameHandle) window.cancelAnimationFrame(frameHandle);
    segmenter?.close();
    segmenter = null;
    canvas.width = 1;
    canvas.height = 1;
  };

  onStatus("loading", "Powering up Super Saiyan battlefield…");

  try {
    const moduleUrl: string = VISION_MODULE_URL;
    const vision = await import(/* @vite-ignore */ moduleUrl) as VisionModule;
    if (disposed) return stop;

    const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_URL);
    if (disposed) return stop;

    const backgroundImage = new Image();
    backgroundImage.decoding = "async";
    backgroundImage.src = SAIYAN_BACKGROUND_URL;
    await backgroundImage.decode();
    if (disposed) return stop;

    segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MULTICLASS_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true
    });
    if (disposed) return stop;

    const labels = segmenter.getLabels().map(label => label.toLowerCase());
    const foundPersonIndex = labels.findIndex(label => label.includes("person"));
    const personMaskIndex = foundPersonIndex >= 0 ? foundPersonIndex : 1;
    const canvasContext = canvas.getContext("2d", { alpha: false });
    if (!canvasContext) throw new Error("The Super Saiyan canvas could not be initialized.");

    maskCanvas = document.createElement("canvas");
    maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
    hairMaskCanvas = document.createElement("canvas");
    hairMaskContext = hairMaskCanvas.getContext("2d", { willReadFrequently: true });
    inferenceCanvas = document.createElement("canvas");
    inferenceContext = inferenceCanvas.getContext("2d", { willReadFrequently: true });
    personCanvas = document.createElement("canvas");
    personContext = personCanvas.getContext("2d");
    if (!maskContext || !hairMaskContext || !inferenceContext || !personContext) throw new Error("The person cutout renderer could not be initialized.");

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_RENDER_DPR);
      const pixelWidth = Math.max(1, Math.round(bounds.width * dpr));
      const pixelHeight = Math.max(1, Math.round(bounds.height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      canvasContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width: bounds.width, height: bounds.height };
    };

    const acceptSegmentation = (result: ImageSegmenterResult) => {
      if (disposed || failed) {
        result.close?.();
        return;
      }
      try {
        const masks = result.confidenceMasks;
        const personMask = masks?.[personMaskIndex] ?? masks?.[1] ?? masks?.[0];
        if (!personMask || personMask.width < 1 || personMask.height < 1) {
          throw new Error("The person-segmentation model did not return a usable mask.");
        }
        if (maskCanvas!.width !== personMask.width || maskCanvas!.height !== personMask.height) {
          maskCanvas!.width = personMask.width;
          maskCanvas!.height = personMask.height;
          personImageData = maskContext!.createImageData(personMask.width, personMask.height);
          smoothedConfidence = new Float32Array(personMask.width * personMask.height);
        }
        const confidence = personMask.getAsFloat32Array();
        const personImage = personImageData!;
        const personPixels = personImage.data;
        const pixelCount = Math.min(confidence.length, personMask.width * personMask.height);
        const smoothed = smoothedConfidence!;
        for (let index = 0; index < pixelCount; index += 1) {
          const raw = confidence[index];
          const prev = smoothed[index];
          const next = raw > prev ? prev * 0.28 + raw * 0.72 : prev * 0.62 + raw * 0.38;
          smoothed[index] = next;
          const alpha = Math.round(smoothStep(0.16, 0.52, next) * 255);
          const offset = index * 4;
          personPixels[offset] = 255;
          personPixels[offset + 1] = 255;
          personPixels[offset + 2] = 255;
          personPixels[offset + 3] = alpha;
        }
        maskContext!.putImageData(personImage, 0, 0);

        const armPoints = getArmProtectionPoints?.();
        if (armPoints && armPoints.length > 0) {
          const mw = maskCanvas!.width;
          const mh = maskCanvas!.height;
          for (const pt of armPoints) {
            const px = pt.x * mw;
            const py = pt.y * mh;
            const pr = Math.max(8, pt.radius * Math.max(mw, mh));
            const grad = maskContext!.createRadialGradient(px, py, pr * 0.35, px, py, pr);
            grad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
            grad.addColorStop(1, "rgba(255, 255, 255, 0)");
            maskContext!.fillStyle = grad;
            maskContext!.beginPath();
            maskContext!.arc(px, py, pr, 0, Math.PI * 2);
            maskContext!.fill();
          }
        }

        if (!isReady) {
          isReady = true;
          onStatus("ready", "Super Saiyan aura & battlefield live.");
        }
      } catch (error) {
        failed = true;
        const message = error instanceof Error ? error.message : String(error);
        onStatus("error", message);
      } finally {
        segmentInFlight = false;
        result.close?.();
      }
    };

    const loop = (now: number) => {
      if (disposed || failed) return;
      const { width, height } = resize();
      if (width > 1 && height > 1 && particles.length === 0) {
        particles = createKiParticles(width, height);
      }

      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
        if (!segmentInFlight && video.currentTime !== lastVideoTime && now - lastSegmentAt >= SEGMENT_INTERVAL_MS) {
          lastVideoTime = video.currentTime;
          lastSegmentAt = now;
          segmentInFlight = true;
          const targetW = Math.min(240, video.videoWidth);
          const targetH = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * targetW));
          if (inferenceCanvas!.width !== targetW || inferenceCanvas!.height !== targetH) {
            inferenceCanvas!.width = targetW;
            inferenceCanvas!.height = targetH;
          }
          inferenceContext!.drawImage(video, 0, 0, targetW, targetH);
          segmenter!.segmentForVideo(inferenceCanvas!, now, acceptSegmentation);
        }

        if (isReady && maskCanvas!.width > 0 && now - lastRenderAt >= 30) {
          drawSaiyanEnvironment(canvasContext, backgroundImage, width, height, now, particles, lastRenderAt);
          lastRenderAt = now;

          const sourceW = video.videoWidth;
          const sourceH = video.videoHeight;
          const zoom = getZoom();
          const fit = Math.max(width / sourceW, height / sourceH) * zoom;
          const drawW = sourceW * fit;
          const drawH = sourceH * fit;
          const drawX = (width - drawW) / 2;
          const drawY = (height - drawH) / 2;

          if (personCanvas!.width !== Math.round(width) || personCanvas!.height !== Math.round(height)) {
            personCanvas!.width = Math.max(1, Math.round(width));
            personCanvas!.height = Math.max(1, Math.round(height));
          }
          personContext!.clearRect(0, 0, personCanvas!.width, personCanvas!.height);
          personContext!.save();
          if (mirrorOutput) {
            personContext!.translate(personCanvas!.width, 0);
            personContext!.scale(-1, 1);
          }
          personContext!.drawImage(video, drawX, drawY, drawW, drawH);
          personContext!.globalCompositeOperation = "destination-in";
          personContext!.drawImage(maskCanvas!, drawX, drawY, drawW, drawH);
          personContext!.restore();

          // Draw character directly (aura column behind + foreground body aura & electricity)
          canvasContext.drawImage(personCanvas!, 0, 0, width, height);
          canvasContext.save();
          canvasContext.globalCompositeOperation = "lighter";
          const keyLight = canvasContext.createRadialGradient(
            width * 0.5, height * 0.6, width * 0.1,
            width * 0.5, height * 0.58, Math.max(width * 0.92, height * 0.58)
          );
          keyLight.addColorStop(0, "rgba(255, 225, 80, 0.24)");
          keyLight.addColorStop(0.58, "rgba(255, 190, 0, 0.13)");
          keyLight.addColorStop(1, "rgba(255, 215, 0, 0)");
          canvasContext.fillStyle = keyLight;
          canvasContext.fillRect(0, 0, width, height);
          canvasContext.restore();

          // Foreground electricity crackling around shoulders, arms, torso, and waist
          if (Math.sin(now * 0.037) > -0.1) {
            drawBranchingLightning(
              canvasContext,
              width * (0.2 + Math.sin(now * 0.05) * 0.05),
              height * 0.46,
              width * (0.28 + Math.cos(now * 0.07) * 0.06),
              height * 0.88,
              now * 0.015 + 3.1
            );
          }
          if (Math.cos(now * 0.043) > -0.1) {
            drawBranchingLightning(
              canvasContext,
              width * (0.8 + Math.cos(now * 0.05) * 0.05),
              height * 0.44,
              width * (0.72 + Math.sin(now * 0.07) * 0.06),
              height * 0.88,
              now * 0.018 + 7.4
            );
          }
        }
      }
      frameHandle = window.requestAnimationFrame(loop);
    };

    frameHandle = window.requestAnimationFrame(loop);
  } catch (error) {
    if (!disposed) {
      const message = error instanceof Error ? error.message : String(error);
      onStatus("error", message);
    }
  }

  return stop;
}
