import { getDetectionRulesFor } from "../../shared/detection-config";

export interface DemonFeaturePoint {
  /** X position normalized to the mirrored camera frame (0–1). */
  x: number;
  /** Y position normalized to the camera frame (0–1). */
  y: number;
  /** Feature width as a fraction of the camera-frame width. */
  width: number;
}

export interface DemonFacePose {
  leftEye: DemonFeaturePoint;
  rightEye: DemonFeaturePoint;
  leftHorn: DemonFeaturePoint;
  rightHorn: DemonFeaturePoint;
  /** Mouth center and width for face-attached happy/sad reactions. */
  mouth: DemonFeaturePoint;
  /** Crown/above-forehead anchor for pinning a joining viewer's avatar & name. */
  headTop: DemonFeaturePoint;
}

export type DemonTrackingStatus = "loading" | "ready" | "error";

type Landmark = { x: number; y: number; z?: number };
type BlendshapeCategory = { categoryName: string; score: number };
type FaceLandmarkerResult = { faceLandmarks?: Landmark[][]; faceBlendshapes?: Array<{ categories?: BlendshapeCategory[] }> };
type FaceLandmarkerInstance = {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceLandmarkerResult;
  close(): void;
};
type VisionModule = {
  FilesetResolver: { forVisionTasks(wasmPath: string): Promise<unknown> };
  FaceLandmarker: {
    createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<FaceLandmarkerInstance>;
  };
};

const VISION_VERSION = "0.10.21";
const VISION_MODULE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

function distance(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Landmark, b: Landmark): Landmark {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function outputPoint(point: Landmark, width: number, mirrorOutput: boolean): DemonFeaturePoint {
  return { x: mirrorOutput ? 1 - point.x : point.x, y: point.y, width };
}

/** Converts MediaPipe Face Mesh landmarks into overlay anchors. */
export function findDemonFacePose(landmarks: Landmark[], mirrorOutput = true): DemonFacePose | null {
  if (landmarks.length < 468) return null;

  // Iris centers anchor the eye glow; eye-corner distances determine its size.
  const eyeLeftCenter = landmarks.length > 468 ? landmarks[468] : midpoint(landmarks[33], landmarks[133]);
  const eyeRightCenter = landmarks.length > 473 ? landmarks[473] : midpoint(landmarks[362], landmarks[263]);
  const eyeLeftWidth = distance(landmarks[33], landmarks[133]) * 1.65;
  const eyeRightWidth = distance(landmarks[362], landmarks[263]) * 1.65;

  // Face-side landmarks estimate head width. Landmark 10 sits near the upper forehead.
  const faceWidth = distance(landmarks[127], landmarks[356]);
  const forehead = landmarks[10];
  const faceCenterX = (landmarks[127].x + landmarks[356].x) / 2;
  const hornOffset = faceWidth * 0.27;
  const hornY = Math.max(0.015, forehead.y + faceWidth * 0.035);
  const hornWidth = faceWidth * 0.2;
  const mouthCenter = midpoint(landmarks[13], landmarks[14]);
  const mouthWidth = distance(landmarks[61], landmarks[291]) * 1.65;
  const leftHorn: Landmark = { x: faceCenterX - hornOffset, y: hornY };
  const rightHorn: Landmark = { x: faceCenterX + hornOffset, y: hornY };
  const headTop: Landmark = { x: faceCenterX, y: Math.max(0.02, forehead.y - faceWidth * 0.44) };
  const headTopWidth = faceWidth * 0.62;

  if (!Number.isFinite(faceWidth) || faceWidth < 0.04) return null;
  return {
    leftEye: outputPoint(eyeLeftCenter, eyeLeftWidth, mirrorOutput),
    rightEye: outputPoint(eyeRightCenter, eyeRightWidth, mirrorOutput),
    leftHorn: outputPoint(leftHorn, hornWidth, mirrorOutput),
    rightHorn: outputPoint(rightHorn, hornWidth, mirrorOutput),
    mouth: outputPoint(mouthCenter, mouthWidth, mirrorOutput),
    headTop: outputPoint(headTop, headTopWidth, mirrorOutput)
  };
}

export type FacialExpression = "sad" | "happy";

/** Uses bilateral MediaPipe blendshapes and thresholds owned by detection-config.ts. */
export function classifyFacialExpression(categories: BlendshapeCategory[]): { expression: FacialExpression; confidence: number } | null {
  const score = (name: string) => categories.find(item => item.categoryName === name)?.score ?? 0;
  const average = (...names: string[]) => names.reduce((sum, name) => sum + score(name), 0) / names.length;
  const rules = getDetectionRulesFor("facial");

  const happyRule = rules.find(rule => rule.trigger.kind === "facial-expression" && rule.trigger.expression === "happy");
  if (happyRule?.trigger.kind === "facial-expression" && happyRule.trigger.expression === "happy") {
    const tuning = happyRule.trigger.facialTuning;
    if (tuning.expression === "happy") {
      const smileLeft = score("mouthSmileLeft");
      const smileRight = score("mouthSmileRight");
      const smileAverage = average("mouthSmileLeft", "mouthSmileRight");
      const cheekLeft = score("cheekSquintLeft");
      const cheekRight = score("cheekSquintRight");
      const cheekAverage = average("cheekSquintLeft", "cheekSquintRight");
      if (smileLeft >= tuning.minimumSmilePerSide && smileRight >= tuning.minimumSmilePerSide &&
          smileAverage >= tuning.minimumSmileAverage && cheekLeft >= tuning.minimumCheekPerSide &&
          cheekRight >= tuning.minimumCheekPerSide && cheekAverage >= tuning.minimumCheekAverage) {
        const extraSmile = Math.max(0, smileAverage - tuning.minimumSmileAverage);
        const extraCheeks = Math.max(0, cheekAverage - tuning.minimumCheekAverage);
        const optionalExpression = Math.max(average("eyeSquintLeft", "eyeSquintRight"), score("jawOpen"));
        const confidence = Math.min(0.99, happyRule.minimumConfidence + extraSmile * 0.28 + extraCheeks * 0.22 + optionalExpression * 0.06);
        return { expression: "happy", confidence };
      }
    }
  }

  const sadRule = rules.find(rule => rule.trigger.kind === "facial-expression" && rule.trigger.expression === "sad");
  if (sadRule?.trigger.kind === "facial-expression" && sadRule.trigger.expression === "sad") {
    const tuning = sadRule.trigger.facialTuning;
    if (tuning.expression === "sad") {
      const frownLeft = score("mouthFrownLeft");
      const frownRight = score("mouthFrownRight");
      const frownAverage = average("mouthFrownLeft", "mouthFrownRight");
      const innerBrow = score("browInnerUp");
      const supportingTension = Math.max(average("browDownLeft", "browDownRight"), average("mouthPressLeft", "mouthPressRight"));
      if (frownLeft >= tuning.minimumFrownPerSide && frownRight >= tuning.minimumFrownPerSide &&
          frownAverage >= tuning.minimumFrownAverage && innerBrow >= tuning.minimumInnerBrow &&
          supportingTension >= tuning.minimumSupportingTension) {
        const extraFrown = Math.max(0, frownAverage - tuning.minimumFrownAverage);
        const extraBrow = Math.max(0, innerBrow - tuning.minimumInnerBrow);
        const extraTension = Math.max(0, supportingTension - tuning.minimumSupportingTension);
        const confidence = Math.min(0.98, sadRule.minimumConfidence + extraFrown * 0.25 + extraBrow * 0.18 + extraTension * 0.16);
        return { expression: "sad", confidence };
      }
    }
  }
  return null;
}

/** Loads MediaPipe Face Landmarker on demand and tracks one face locally. */
export async function startDemonFaceTracking(
  video: HTMLVideoElement,
  onPose: (pose: DemonFacePose | null) => void,
  onStatus: (status: DemonTrackingStatus, message?: string) => void,
  mirrorOutput = true,
  onExpression?: (expression: FacialExpression, confidence: number) => void
): Promise<() => void> {
  let disposed = false;
  let frameHandle = 0;
  let landmarker: FaceLandmarkerInstance | null = null;
  let lastVideoTime = -1;
  let lastInferenceAt = 0;
  let lastFaceAt = 0;
  let smoothed: DemonFacePose | null = null;

  onStatus("loading", "Loading the on-device face effects model…");
  try {
    const moduleUrl: string = VISION_MODULE_URL;
    const vision = await import(/* @vite-ignore */ moduleUrl) as VisionModule;
    if (disposed) return () => undefined;
    const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_URL);
    if (disposed) return () => undefined;
    landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO",
      numFaces: 1,
      minFaceDetectionConfidence: 0.55,
      minFacePresenceConfidence: 0.55,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: false
    });
    if (disposed) {
      landmarker.close();
      return () => undefined;
    }
    onStatus("ready", "Facial features are tracking locally.");
    const expressionRules = new Map<FacialExpression, { minimumConfidence: number; stabilityMs: number }>();
    for (const rule of getDetectionRulesFor("facial")) {
      if (rule.trigger.kind === "facial-expression") {
        expressionRules.set(rule.trigger.expression, {
          minimumConfidence: rule.minimumConfidence,
          stabilityMs: rule.stabilityMs ?? 420
        });
      }
    }
    const expressionState = new Map<FacialExpression, { startedAt: number | null; lastDetectedAt: number; active: boolean }>(
      [...expressionRules.keys()].map(expression => [expression, { startedAt: null, lastDetectedAt: 0, active: false }])
    );

    const loop = (now: number) => {
      if (disposed) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime && now - lastInferenceAt >= 66) {
        lastVideoTime = video.currentTime;
        lastInferenceAt = now;
        try {
          const result = landmarker!.detectForVideo(video, now);
          const detected = result.faceLandmarks?.[0] ? findDemonFacePose(result.faceLandmarks[0], mirrorOutput) : null;
          if (detected) {
            lastFaceAt = now;
            const blend = (previous: DemonFeaturePoint, next: DemonFeaturePoint): DemonFeaturePoint => ({
              x: previous.x * 0.58 + next.x * 0.42,
              y: previous.y * 0.58 + next.y * 0.42,
              width: previous.width * 0.65 + next.width * 0.35
            });
            smoothed = smoothed ? {
              leftEye: blend(smoothed.leftEye, detected.leftEye),
              rightEye: blend(smoothed.rightEye, detected.rightEye),
              leftHorn: blend(smoothed.leftHorn, detected.leftHorn),
              rightHorn: blend(smoothed.rightHorn, detected.rightHorn),
              mouth: blend(smoothed.mouth, detected.mouth),
              headTop: blend(smoothed.headTop, detected.headTop)
            } : detected;
            onPose(smoothed);
            const categories = result.faceBlendshapes?.[0]?.categories ?? [];
            const expression = classifyFacialExpression(categories);
            for (const [name, state] of expressionState) {
              const rule = expressionRules.get(name);
              if (expression?.expression === name && expression.confidence >= (rule?.minimumConfidence ?? 1)) {
                state.startedAt ??= now;
                state.lastDetectedAt = now;
                if (!state.active && now - state.startedAt >= (rule?.stabilityMs ?? 420)) {
                  state.active = true;
                  onExpression?.(name, expression.confidence);
                }
              } else if (state.lastDetectedAt > 0 && now - state.lastDetectedAt >= 550) {
                state.startedAt = null;
                state.lastDetectedAt = 0;
                state.active = false;
              }
            }
          } else if (now - lastFaceAt > 180) {
            smoothed = null;
            onPose(null);
            // Losing the face must re-arm expression edges. Otherwise an
            // expression held before leaving frame could never trigger again.
            for (const state of expressionState.values()) {
              if (state.lastDetectedAt > 0 && now - state.lastDetectedAt >= 550) {
                state.startedAt = null;
                state.lastDetectedAt = 0;
                state.active = false;
              }
            }
          }
        } catch (error) {
          console.error("[LiveFX] Face tracking frame failed:", error);
        }
      }
      frameHandle = window.requestAnimationFrame(loop);
    };
    frameHandle = window.requestAnimationFrame(loop);
  } catch (error) {
    if (!disposed) {
      const message = error instanceof Error ? error.message : String(error);
      onStatus("error", message);
      console.error("[LiveFX] Demon face tracking initialization failed:", error);
    }
  }

  return () => {
    disposed = true;
    if (frameHandle) window.cancelAnimationFrame(frameHandle);
    landmarker?.close();
    landmarker = null;
    onPose(null);
  };
}
