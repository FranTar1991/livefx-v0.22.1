/**
 * Replaces the camera background with a bundled cinematic inferno image plus
 * locally animated atmosphere, while keeping the person in front. Segmentation
 * and scene rendering stay outside React so
 * the Output component remains a presentation/composition layer.
 */
export type HellSceneStatus = "loading" | "ready" | "error";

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

type Ember = {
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
const SELFIE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
const HELL_BACKGROUND_URL = new URL("../super-saiyan/assets/saiyan-arena.png", import.meta.url).href;
const SEGMENT_INTERVAL_MS = 95;
const MAX_RENDER_DPR = 1.5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothStep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeEmbers(width: number, height: number, count: number): Ember[] {
  return Array.from({ length: count }, (_, index) => ({
    x: Math.random() * width,
    y: Math.random() * height,
    speed: 18 + Math.random() * 72,
    drift: (Math.random() - 0.5) * 26,
    size: 0.7 + Math.random() * 2.6,
    phase: index * 1.71,
    alpha: 0.25 + Math.random() * 0.65
  }));
}

function drawSmoke(context: CanvasRenderingContext2D, width: number, height: number, time: number): void {
  context.save();
  context.filter = "blur(24px)";
  for (let index = 0; index < 8; index += 1) {
    const phase = time * (0.000035 + index * 0.000003) + index * 2.4;
    const x = width * (0.08 + ((index * 0.137 + Math.sin(phase) * 0.035 + 1) % 0.84));
    const y = height * (0.12 + (index % 4) * 0.115 + Math.cos(phase * 1.4) * 0.025);
    const radiusX = width * (0.12 + (index % 3) * 0.035);
    const radiusY = height * (0.045 + (index % 2) * 0.025);
    const glow = context.createRadialGradient(x, y, 0, x, y, radiusX);
    glow.addColorStop(0, index % 2 ? "rgba(112, 13, 17, 0.30)" : "rgba(190, 31, 8, 0.20)");
    glow.addColorStop(1, "rgba(25, 0, 4, 0)");
    context.fillStyle = glow;
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, Math.sin(phase) * 0.15, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawPortalGlow(context: CanvasRenderingContext2D, width: number, height: number, time: number): void {
  const pulse = 0.68 + Math.sin(time * 0.0018) * 0.13;
  const centerX = width * 0.5;
  const centerY = height * 0.235;
  const radius = width * 0.58;
  const glow = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
  glow.addColorStop(0, `rgba(255, 88, 12, ${0.18 * pulse})`);
  glow.addColorStop(0.34, `rgba(255, 38, 8, ${0.12 * pulse})`);
  glow.addColorStop(1, "rgba(30, 0, 5, 0)");
  context.save();
  context.globalCompositeOperation = "screen";
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height * 0.56);
  context.restore();
}

function drawFlame(
  context: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  height: number,
  time: number,
  seed: number
): void {
  const sway = Math.sin(time * 0.004 + seed) * width * 0.14;
  const flicker = 0.82 + Math.sin(time * 0.009 + seed * 1.8) * 0.15;
  const flameHeight = height * flicker;
  const gradient = context.createLinearGradient(x, baseY, x + sway, baseY - flameHeight);
  gradient.addColorStop(0, "rgba(255, 55, 4, 0.02)");
  gradient.addColorStop(0.25, "rgba(255, 74, 4, 0.58)");
  gradient.addColorStop(0.72, "rgba(255, 143, 20, 0.76)");
  gradient.addColorStop(1, "rgba(255, 226, 130, 0.03)");

  context.save();
  context.fillStyle = gradient;
  context.shadowColor = "#ff4200";
  context.shadowBlur = width * 0.35;
  context.beginPath();
  context.moveTo(x - width / 2, baseY);
  context.bezierCurveTo(x - width * 0.62, baseY - flameHeight * 0.33, x + width * 0.45 + sway, baseY - flameHeight * 0.52, x + sway, baseY - flameHeight);
  context.bezierCurveTo(x + width * 0.75 + sway, baseY - flameHeight * 0.53, x + width * 0.38, baseY - flameHeight * 0.2, x + width / 2, baseY);
  context.closePath();
  context.fill();
  context.restore();
}

function drawLavaFlows(context: CanvasRenderingContext2D, width: number, height: number, time: number): void {
  context.save();
  context.globalCompositeOperation = "screen";
  for (let index = 0; index < 11; index += 1) {
    const side = index % 2 === 0 ? 1 : -1;
    const lane = Math.floor(index / 2);
    const startX = side > 0 ? width * (0.05 + lane * 0.032) : width * (0.95 - lane * 0.032);
    const startY = height * (0.79 + (lane % 3) * 0.045);
    const drift = Math.sin(time * 0.0012 + index * 1.7) * width * 0.018;
    const endX = startX + side * width * (0.1 + (lane % 4) * 0.045) + drift;
    const endY = Math.min(height * 0.99, startY + height * (0.12 + (lane % 3) * 0.025));
    context.beginPath();
    context.moveTo(startX, startY);
    context.bezierCurveTo(startX + side * width * 0.035, startY + height * 0.06, endX - side * width * 0.04, endY - height * 0.04, endX, endY);
    context.strokeStyle = index % 3 === 0 ? "rgba(255, 226, 106, 0.64)" : "rgba(255, 91, 13, 0.58)";
    context.lineWidth = index % 3 === 0 ? 2.1 : 1.3;
    context.shadowColor = "#ff4300";
    context.shadowBlur = 10 + Math.sin(time * 0.003 + index) * 4;
    context.stroke();
  }
  context.restore();
}

function updateEmbers(embers: Ember[], width: number, height: number, elapsedSeconds: number, time: number): void {
  for (const ember of embers) {
    ember.y -= ember.speed * elapsedSeconds;
    ember.x += (ember.drift + Math.sin(time * 0.0015 + ember.phase) * 12) * elapsedSeconds;
    if (ember.y < -10) {
      ember.y = height + Math.random() * height * 0.12;
      ember.x = Math.random() * width;
    }
    if (ember.x < -10) ember.x = width + 10;
    if (ember.x > width + 10) ember.x = -10;
  }
}

function drawEmbers(context: CanvasRenderingContext2D, embers: Ember[], time: number, frontLayer = false): void {
  context.save();
  context.globalCompositeOperation = "screen";
  for (const ember of embers) {
    const pulse = 0.68 + Math.sin(time * 0.006 + ember.phase) * 0.28;
    context.globalAlpha = ember.alpha * pulse * (frontLayer ? 0.76 : 0.48);
    context.fillStyle = ember.phase % 2 > 1 ? "#ffb13d" : "#ff4b16";
    context.shadowColor = "#ff430a";
    context.shadowBlur = ember.size * (frontLayer ? 7 : 4);
    context.beginPath();
    context.arc(ember.x, ember.y, ember.size * (frontLayer ? 1.25 : 0.85), 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawHellEnvironment(
  context: CanvasRenderingContext2D,
  backgroundImage: HTMLImageElement,
  width: number,
  height: number,
  time: number,
  embers: Ember[],
  previousFrameAt: number
): void {
  const elapsed = previousFrameAt ? clamp((time - previousFrameAt) / 1000, 0, 0.05) : 1 / 30;
  updateEmbers(embers, width, height, elapsed, time);

  // The bundled cinematic landscape is the stable base; a very slow camera
  // drift, animated smoke, portal glow, flame tongues, lava filaments and
  // embers make the entire environment feel alive without hiding the subject.
  const drift = 1.012 + (Math.sin(time * 0.00016) + 1) * 0.008;
  const coverScale = Math.max(width / backgroundImage.width, height / backgroundImage.height) * drift;
  const imageWidth = backgroundImage.width * coverScale;
  const imageHeight = backgroundImage.height * coverScale;
  context.clearRect(0, 0, width, height);
  context.drawImage(backgroundImage, (width - imageWidth) / 2, (height - imageHeight) / 2, imageWidth, imageHeight);

  const atmosphericTint = context.createLinearGradient(0, 0, 0, height);
  atmosphericTint.addColorStop(0, "rgba(20, 0, 8, 0.08)");
  atmosphericTint.addColorStop(0.5, "rgba(48, 0, 7, 0.1)");
  atmosphericTint.addColorStop(1, "rgba(12, 0, 5, 0.23)");
  context.fillStyle = atmosphericTint;
  context.fillRect(0, 0, width, height);

  drawSmoke(context, width, height, time);
  drawPortalGlow(context, width, height, time);
  drawFlame(context, width * 0.025, height * 0.88, width * 0.075, height * 0.22, time, 1.1);
  drawFlame(context, width * 0.105, height * 0.89, width * 0.055, height * 0.16, time, 2.4);
  drawFlame(context, width * 0.89, height * 0.89, width * 0.06, height * 0.18, time, 3.7);
  drawFlame(context, width * 0.975, height * 0.87, width * 0.08, height * 0.23, time, 4.8);
  drawLavaFlows(context, width, height, time);
  drawEmbers(context, embers, time);

  // Dark vignette keeps the camera cutout readable against the bright gate.
  const vignette = context.createRadialGradient(width * 0.5, height * 0.47, width * 0.16, width * 0.5, height * 0.5, width * 0.84);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(0.7, "rgba(0, 0, 0, 0.05)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.58)");
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);
}

/**
 * Starts local selfie segmentation and a procedural animated inferno. The
 * original video remains visible until the first valid person mask is ready;
 * callers can therefore fail safely without ever showing a black output.
 */
export async function startHellSceneRenderer(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  getZoom: () => number,
  onStatus: (status: HellSceneStatus, message?: string) => void,
  mirrorOutput = true
): Promise<() => void> {
  let disposed = false;
  let frameHandle = 0;
  let segmenter: ImageSegmenterInstance | null = null;
  let lastSegmentAt = 0;
  let lastVideoTime = -1;
  let lastRenderAt = 0;
  let isReady = false;
  let failed = false;
  let maskCanvas: HTMLCanvasElement | null = null;
  let maskContext: CanvasRenderingContext2D | null = null;
  let inferenceCanvas: HTMLCanvasElement | null = null;
  let inferenceContext: CanvasRenderingContext2D | null = null;
  let personCanvas: HTMLCanvasElement | null = null;
  let personContext: CanvasRenderingContext2D | null = null;
  let embers: Ember[] = [];

  const stop = () => {
    if (disposed) return;
    disposed = true;
    if (frameHandle) window.cancelAnimationFrame(frameHandle);
    segmenter?.close();
    segmenter = null;
    canvas.width = 1;
    canvas.height = 1;
  };

  onStatus("loading", "Loading the local person-segmentation model and building the inferno…");

  try {
    const moduleUrl: string = VISION_MODULE_URL;
    const vision = await import(/* @vite-ignore */ moduleUrl) as VisionModule;
    if (disposed) return stop;

    const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_URL);
    if (disposed) return stop;

    const backgroundImage = new Image();
    backgroundImage.decoding = "async";
    backgroundImage.src = HELL_BACKGROUND_URL;
    await backgroundImage.decode();
    if (disposed) return stop;

    segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: SELFIE_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO",
      outputCategoryMask: false,
      outputConfidenceMasks: true
    });
    if (disposed) return stop;

    const labels = segmenter.getLabels().map(label => label.toLowerCase());
    const foundPersonMaskIndex = labels.findIndex(label => label.includes("person"));
    const personMaskIndex = foundPersonMaskIndex >= 0 ? foundPersonMaskIndex : 1;
    const canvasContext = canvas.getContext("2d", { alpha: false });
    if (!canvasContext) throw new Error("The animated background canvas could not be initialized.");

    maskCanvas = document.createElement("canvas");
    maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
    inferenceCanvas = document.createElement("canvas");
    inferenceContext = inferenceCanvas.getContext("2d", { willReadFrequently: true });
    personCanvas = document.createElement("canvas");
    personContext = personCanvas.getContext("2d");
    if (!maskContext || !inferenceContext || !personContext) throw new Error("The person cutout renderer could not be initialized.");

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
        const mask = masks?.[personMaskIndex] ?? masks?.[1] ?? masks?.[0];
        if (!mask || mask.width < 1 || mask.height < 1) {
          throw new Error("The person-segmentation model did not return a usable mask.");
        }
        if (maskCanvas!.width !== mask.width || maskCanvas!.height !== mask.height) {
          maskCanvas!.width = mask.width;
          maskCanvas!.height = mask.height;
        }
        const confidence = mask.getAsFloat32Array();
        const image = maskContext!.createImageData(mask.width, mask.height);
        const pixels = image.data;
        const pixelCount = Math.min(confidence.length, mask.width * mask.height);
        for (let index = 0; index < pixelCount; index += 1) {
          const alpha = Math.round(smoothStep(0.22, 0.68, confidence[index]) * 255);
          const offset = index * 4;
          pixels[offset] = 255;
          pixels[offset + 1] = 255;
          pixels[offset + 2] = 255;
          pixels[offset + 3] = alpha;
        }
        maskContext!.putImageData(image, 0, 0);
        if (!isReady) {
          isReady = true;
          onStatus("ready", "Animated inferno active. Your camera background is replaced locally.");
        }
      } catch (error) {
        failed = true;
        const message = error instanceof Error ? error.message : String(error);
        onStatus("error", message);
        console.error("[LiveFX] Could not process the hell-scene person mask:", error);
      } finally {
        // MediaPipe documents callback masks as valid only during this callback.
        // Release their underlying WASM/GPU allocations once our canvas copy is done.
        result.close?.();
      }
    };

    const render = (now: number) => {
      if (disposed) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.currentTime !== lastVideoTime && now - lastSegmentAt >= SEGMENT_INTERVAL_MS) {
        lastVideoTime = video.currentTime;
        lastSegmentAt = now;
        try {
          // Downsample before inference. The 256px edge is enough for a live
          // portrait cutout and avoids allocating full-resolution mask buffers.
          const scale = Math.min(256 / video.videoWidth, 256 / video.videoHeight);
          const inferenceWidth = Math.max(1, Math.round(video.videoWidth * scale));
          const inferenceHeight = Math.max(1, Math.round(video.videoHeight * scale));
          if (inferenceCanvas!.width !== inferenceWidth || inferenceCanvas!.height !== inferenceHeight) {
            inferenceCanvas!.width = inferenceWidth;
            inferenceCanvas!.height = inferenceHeight;
          }
          inferenceContext!.drawImage(video, 0, 0, inferenceWidth, inferenceHeight);
          segmenter!.segmentForVideo(inferenceCanvas!, now, acceptSegmentation);
        } catch (error) {
          failed = true;
          const message = error instanceof Error ? error.message : String(error);
          onStatus("error", message);
          console.error("[LiveFX] Hell-scene segmentation failed:", error);
        }
      }

      if (isReady && !failed && personContext && maskCanvas && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        if (lastRenderAt && now - lastRenderAt < 1000 / 30) {
          frameHandle = window.requestAnimationFrame(render);
          return;
        }
        const { width, height } = resize();
        if (embers.length === 0) embers = makeEmbers(width, height, 72);
        const sourceWidth = video.videoWidth;
        const sourceHeight = video.videoHeight;
        if (personCanvas!.width !== sourceWidth || personCanvas!.height !== sourceHeight) {
          personCanvas!.width = sourceWidth;
          personCanvas!.height = sourceHeight;
        }

        // Update the subject with the newest camera frame and soften the mask edge.
        personContext.clearRect(0, 0, sourceWidth, sourceHeight);
        personContext.globalCompositeOperation = "source-over";
        personContext.filter = "none";
        personContext.drawImage(video, 0, 0, sourceWidth, sourceHeight);
        personContext.globalCompositeOperation = "destination-in";
        personContext.filter = "blur(1.2px)";
        personContext.drawImage(maskCanvas, 0, 0, sourceWidth, sourceHeight);
        personContext.filter = "none";
        personContext.globalCompositeOperation = "source-over";

        // Match the Output camera's full-bleed 9:16 object-fit: cover geometry.
        // Using contain here would shrink the person and expose the background
        // around them, unlike the normal camera path.
        const fit = Math.max(width / sourceWidth, height / sourceHeight) * clamp(getZoom(), 0.5, 1.5);
        const displayWidth = sourceWidth * fit;
        const displayHeight = sourceHeight * fit;
        const centerX = width / 2;
        const centerY = height / 2;

        canvasContext.clearRect(0, 0, width, height);
        drawHellEnvironment(canvasContext, backgroundImage, width, height, now, embers, lastRenderAt);

        canvasContext.save();
        canvasContext.translate(centerX, centerY);
        canvasContext.scale(mirrorOutput ? -1 : 1, 1);
        canvasContext.drawImage(personCanvas!, -displayWidth / 2, -displayHeight / 2, displayWidth, displayHeight);
        canvasContext.restore();

        // A few embers drift in front of the subject for depth; most remain behind.
        drawEmbers(canvasContext, embers.slice(0, 20), now, true);
        lastRenderAt = now;
      } else if (!isReady) {
        // Keep the canvas transparent until a valid mask exists; video remains visible.
        const { width, height } = resize();
        canvasContext.clearRect(0, 0, width, height);
      }

      frameHandle = window.requestAnimationFrame(render);
    };

    frameHandle = window.requestAnimationFrame(render);
    return stop;
  } catch (error) {
    if (!disposed) {
      const message = error instanceof Error ? error.message : String(error);
      onStatus("error", message);
      console.error("[LiveFX] Could not initialize the animated hell background:", error);
    }
    segmenter?.close();
    segmenter = null;
    return stop;
  }
}
