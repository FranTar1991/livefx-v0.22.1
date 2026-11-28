import { getDetectionRulesFor } from "../../shared/detection-config";

export interface HeartGesturePosition { x: number; y: number; size: number }
export type HandTrackingStatus = "loading" | "ready" | "error";
export type RecognizedHandGesture = "thumbs-up" | "victory-sign";

type Landmark = { x: number; y: number; z?: number };
type HandLandmarkerResult = { landmarks: Landmark[][] };
type HandLandmarkerInstance = { detectForVideo(video: HTMLVideoElement, timestampMs: number): HandLandmarkerResult; close(): void };
type VisionModule = {
  FilesetResolver: { forVisionTasks(wasmPath: string): Promise<unknown> };
  HandLandmarker: { createFromOptions(fileset: unknown, options: Record<string, unknown>): Promise<HandLandmarkerInstance> };
};

const VISION_VERSION = "0.10.21";
const VISION_MODULE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const VISION_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const HAND_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

function distance(a: Landmark, b: Landmark): number { return Math.hypot(a.x - b.x, a.y - b.y); }

function findHeartGesture(hands: Landmark[][], mirrorOutput: boolean): HeartGesturePosition | null {
  if (hands.length < 2) return null;
  const first = hands[0], second = hands[1];
  if (first.length < 21 || second.length < 21) return null;
  const indexA = first[8], indexB = second[8], thumbA = first[4], thumbB = second[4];
  const indexGap = distance(indexA, indexB), thumbGap = distance(thumbA, thumbB);
  const indexCenter = { x: (indexA.x + indexB.x) / 2, y: (indexA.y + indexB.y) / 2 };
  const thumbCenter = { x: (thumbA.x + thumbB.x) / 2, y: (thumbA.y + thumbB.y) / 2 };
  const verticalGap = thumbCenter.y - indexCenter.y;
  const horizontalOffset = Math.abs(thumbCenter.x - indexCenter.x);
  if (indexGap > 0.17 || thumbGap > 0.19 || verticalGap < 0.045 || verticalGap > 0.42 || horizontalOffset > 0.16) return null;
  const centerX = (indexCenter.x + thumbCenter.x) / 2;
  const centerY = (indexCenter.y + thumbCenter.y) / 2;
  return { x: (mirrorOutput ? 1 - centerX : centerX) * 100, y: centerY * 100, size: Math.max(76, Math.min(190, 82 + verticalGap * 330)) };
}

function fingerExtended(hand: Landmark[], tip: number, pip: number): boolean {
  const wrist = hand[0];
  return distance(wrist, hand[tip]) > distance(wrist, hand[pip]) * 1.16;
}

/** Estimates whether the palm plane faces the camera using MediaPipe depth. */
function palmFacingCameraConfidence(hand: Landmark[]): number {
  const wrist = hand[0], indexMcp = hand[5], pinkyMcp = hand[17];
  if (![wrist.z, indexMcp.z, pinkyMcp.z].every(value => typeof value === "number" && Number.isFinite(value))) return 0;
  const ax = indexMcp.x - wrist.x, ay = indexMcp.y - wrist.y, az = (indexMcp.z ?? 0) - (wrist.z ?? 0);
  const bx = pinkyMcp.x - wrist.x, by = pinkyMcp.y - wrist.y, bz = (pinkyMcp.z ?? 0) - (wrist.z ?? 0);
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const magnitude = Math.hypot(nx, ny, nz);
  return magnitude > 0.00001 ? Math.abs(nz) / magnitude : 0;
}

/** Returns a conservative single-hand gesture classification and confidence. */
export function classifyHandGesture(hand: Landmark[]): { gesture: RecognizedHandGesture; confidence: number } | null {
  if (hand.length < 21) return null;
  const index = fingerExtended(hand, 8, 6);
  const middle = fingerExtended(hand, 12, 10);
  const ring = fingerExtended(hand, 16, 14);
  const pinky = fingerExtended(hand, 20, 18);
  const thumbExtended = distance(hand[4], hand[5]) > distance(hand[3], hand[5]) * 1.12;
  const thumbPointsUp = hand[4].y < hand[3].y - 0.045;

  if (thumbExtended && thumbPointsUp && !index && !middle && !ring && !pinky) {
    const separation = Math.min(1, (hand[3].y - hand[4].y) / 0.16);
    return { gesture: "thumbs-up", confidence: Math.min(0.96, 0.78 + separation * 0.18) };
  }
  if (index && middle && !ring && !pinky) {
    const spread = distance(hand[8], hand[12]);
    const palmFacing = palmFacingCameraConfidence(hand);
    if (spread > 0.045 && palmFacing >= 0.52) {
      return { gesture: "victory-sign", confidence: Math.min(0.97, 0.76 + Math.min(0.12, spread * 0.35) + palmFacing * 0.09) };
    }
  }
  return null;
}

/** Loads MediaPipe once and emits transition-only gesture detections plus the hand-heart position. */
export async function startHandGestureTracking(
  video: HTMLVideoElement,
  onHeart: (position: HeartGesturePosition | null) => void,
  onStatus: (status: HandTrackingStatus, message?: string) => void,
  mirrorOutput = true,
  onDetection?: (gesture: RecognizedHandGesture, confidence: number) => void
): Promise<() => void> {
  let disposed = false;
  let frameHandle = 0;
  let landmarker: HandLandmarkerInstance | null = null;
  let lastVideoTime = -1;
  let lastInferenceAt = 0;
  let lastHeartAt = 0;
  let smoothed: HeartGesturePosition | null = null;
  const gestureThresholds = new Map<RecognizedHandGesture, number>();
  for (const rule of getDetectionRulesFor("gesture")) {
    if (rule.trigger.kind === "hand-gesture" && (rule.trigger.gesture === "thumbs-up" || rule.trigger.gesture === "victory-sign")) {
      gestureThresholds.set(rule.trigger.gesture, rule.minimumConfidence);
    }
  }
  const gestureState = new Map<RecognizedHandGesture, { onFrames: number; offFrames: number; active: boolean; confidence: number }>([
    ["thumbs-up", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }],
    ["victory-sign", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }]
  ]);

  onStatus("loading", "Loading on-device hand tracking model…");
  try {
    const moduleUrl: string = VISION_MODULE_URL;
    const vision = await import(/* @vite-ignore */ moduleUrl) as VisionModule;
    if (disposed) return () => undefined;
    const fileset = await vision.FilesetResolver.forVisionTasks(VISION_WASM_URL);
    if (disposed) return () => undefined;
    landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO", numHands: 2,
      minHandDetectionConfidence: 0.58, minHandPresenceConfidence: 0.58, minTrackingConfidence: 0.52
    });
    if (disposed) { landmarker.close(); return () => undefined; }
    onStatus("ready", "Hand tracking ready: make a heart, thumbs-up, or Victory Sign.");

    const loop = (now: number) => {
      if (disposed) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== lastVideoTime && now - lastInferenceAt >= 66) {
        lastVideoTime = video.currentTime;
        lastInferenceAt = now;
        try {
          const result = landmarker!.detectForVideo(video, now);
          const detectedHeart = findHeartGesture(result.landmarks, mirrorOutput);
          if (detectedHeart) {
            lastHeartAt = now;
            smoothed = smoothed ? {
              x: smoothed.x * 0.58 + detectedHeart.x * 0.42,
              y: smoothed.y * 0.58 + detectedHeart.y * 0.42,
              size: smoothed.size * 0.7 + detectedHeart.size * 0.3
            } : detectedHeart;
            onHeart(smoothed);
          } else if (now - lastHeartAt > 180) { smoothed = null; onHeart(null); }

          const classifications = result.landmarks.map(classifyHandGesture).filter((item): item is NonNullable<typeof item> => Boolean(item));
          for (const gesture of ["thumbs-up", "victory-sign"] as const) {
            const best = classifications.filter(item => item.gesture === gesture).sort((a, b) => b.confidence - a.confidence)[0];
            const state = gestureState.get(gesture)!;
            if (best && best.confidence >= (gestureThresholds.get(gesture) ?? 1)) {
              state.onFrames += 1;
              state.offFrames = 0;
              state.confidence = best.confidence;
              if (!state.active && state.onFrames >= 3) {
                state.active = true;
                onDetection?.(gesture, state.confidence);
              }
            } else {
              state.onFrames = 0;
              state.offFrames += 1;
              if (state.active && state.offFrames >= 4) {
                state.active = false;
                state.offFrames = 0;
              }
            }
          }
        } catch (error) { console.error("[LiveFX] Hand tracking frame failed:", error); }
      }
      frameHandle = window.requestAnimationFrame(loop);
    };
    frameHandle = window.requestAnimationFrame(loop);
  } catch (error) {
    if (!disposed) {
      const message = error instanceof Error ? error.message : String(error);
      onStatus("error", message);
      console.error("[LiveFX] Hand tracking initialization failed:", error);
    }
  }

  return () => {
    disposed = true;
    if (frameHandle) window.cancelAnimationFrame(frameHandle);
    landmarker?.close();
    landmarker = null;
    onHeart(null);
  };
}
