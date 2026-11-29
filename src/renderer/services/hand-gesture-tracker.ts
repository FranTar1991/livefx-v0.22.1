import { getDetectionRulesFor } from "../../shared/detection-config";

export interface HeartGesturePosition { x: number; y: number; size: number }
export interface GenkidamaHandsPose {
  /** Normalized screen coordinates (0..1) of the midpoint between both hands. */
  x: number;
  y: number;
  /** Distance between hands in normalized screen coordinates. */
  handGap: number;
  /** Average apparent hand size (wrist to middle MCP) in normalized coordinates. */
  handScale: number;
  /** True when both hands are raised above the presenter's head to gather energy. */
  raisedAboveHead: boolean;
  /** True when both hands thrust forward/downward to throw the Genkidama. */
  throwingForward: boolean;
}
export type HandTrackingStatus = "loading" | "ready" | "error";
export type RecognizedHandGesture = "thumbs-up" | "thumbs-down" | "victory-sign" | "hand-over-mouth" | "arms-crossed";

type Landmark = { x: number; y: number; z?: number };
type Handedness = Array<{ categoryName?: string; score?: number }>;
type HandLandmarkerResult = { landmarks: Landmark[][]; handednesses?: Handedness[] };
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
  if (
    indexGap > 0.13 ||
    thumbGap > 0.15 ||
    verticalGap < 0.045 ||
    verticalGap > 0.36 ||
    horizontalOffset > 0.13 ||
    Math.min(indexCenter.y, thumbCenter.y) < 0.28
  ) {
    return null;
  }
  const centerX = (indexCenter.x + thumbCenter.x) / 2;
  const centerY = (indexCenter.y + thumbCenter.y) / 2;
  return { x: (mirrorOutput ? 1 - centerX : centerX) * 100, y: centerY * 100, size: Math.max(76, Math.min(190, 82 + verticalGap * 330)) };
}

/** Detects two hands raised above head (activation/gathering) or thrusting forward (throw). */
export function detectGenkidamaHands(hands: Landmark[][], mirrorOutput: boolean): GenkidamaHandsPose | null {
  if (hands.length < 2) return null;
  const first = hands[0];
  const second = hands[1];
  if (first.length < 21 || second.length < 21) return null;
  const palmA = { x: (first[0].x + first[9].x) / 2, y: (first[0].y + first[9].y) / 2 };
  const palmB = { x: (second[0].x + second[9].x) / 2, y: (second[0].y + second[9].y) / 2 };
  const mappedA = { x: mirrorOutput ? 1 - palmA.x : palmA.x, y: palmA.y };
  const mappedB = { x: mirrorOutput ? 1 - palmB.x : palmB.x, y: palmB.y };
  const handGap = Math.hypot(mappedA.x - mappedB.x, mappedA.y - mappedB.y);
  const scaleA = distance(first[0], first[9]);
  const scaleB = distance(second[0], second[9]);
  const handScale = (scaleA + scaleB) / 2;
  const raisedAboveHead =
    Math.max(mappedA.y, mappedB.y) < 0.38 &&
    Math.min(mappedA.y, mappedB.y) < 0.32 &&
    handGap < 0.65;
  const palmsForward =
    palmFacingCameraConfidence(first) >= 0.35 &&
    palmFacingCameraConfidence(second) >= 0.35;
  const throwingForward =
    (mappedA.y >= 0.45 && mappedB.y >= 0.45) ||
    (palmsForward && (mappedA.y >= 0.36 || mappedB.y >= 0.36) && handScale >= 0.095);
  return {
    x: (mappedA.x + mappedB.x) / 2,
    y: (mappedA.y + mappedB.y) / 2,
    handGap,
    handScale,
    raisedAboveHead,
    throwingForward
  };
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
  const thumbPointsDown = hand[4].y > hand[3].y + 0.045;

  if (thumbExtended && thumbPointsUp && !index && !middle && !ring && !pinky) {
    const separation = Math.min(1, (hand[3].y - hand[4].y) / 0.16);
    return { gesture: "thumbs-up", confidence: Math.min(0.96, 0.78 + separation * 0.18) };
  }
  if (thumbExtended && thumbPointsDown && !index && !middle && !ring && !pinky) {
    const separation = Math.min(1, (hand[4].y - hand[3].y) / 0.16);
    return { gesture: "thumbs-down", confidence: Math.min(0.96, 0.78 + separation * 0.18) };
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

/** Detects a hand covering the tracked mouth area. */
export function classifyHandOverMouth(
  hands: Landmark[][],
  mouthAnchor: { x: number; y: number; width: number } | null | undefined,
  mirrorOutput = true
): { gesture: "hand-over-mouth"; confidence: number } | null {
  if (!mouthAnchor || hands.length === 0) return null;
  const threshold = Math.max(0.085, mouthAnchor.width * 0.95);
  for (const hand of hands) {
    if (hand.length < 13) continue;
    const palmCenter = hand[9];
    const mappedX = mirrorOutput ? 1 - palmCenter.x : palmCenter.x;
    const dist = Math.hypot(mappedX - mouthAnchor.x, palmCenter.y - mouthAnchor.y);
    if (dist <= threshold) {
      const closeness = Math.max(0, 1 - dist / threshold);
      return { gesture: "hand-over-mouth", confidence: Math.min(0.96, 0.80 + closeness * 0.16) };
    }
  }
  return null;
}

/** Detects two arms crossed in front of the camera (Right hand on the right, Left hand on the left in raw sensor space). */
export function classifyTwoHandCrossed(
  landmarks: Landmark[][],
  handednesses?: Handedness[]
): { gesture: "arms-crossed"; confidence: number } | null {
  if (landmarks.length < 2 || !handednesses || handednesses.length < 2) return null;
  let leftIndex = -1;
  let rightIndex = -1;
  let minScore = 1;
  for (let i = 0; i < 2; i += 1) {
    const entry = handednesses[i]?.[0];
    if (!entry?.categoryName || typeof entry.score !== "number" || entry.score < 0.65) return null;
    if (entry.categoryName === "Left") { leftIndex = i; minScore = Math.min(minScore, entry.score); }
    if (entry.categoryName === "Right") { rightIndex = i; minScore = Math.min(minScore, entry.score); }
  }
  if (leftIndex < 0 || rightIndex < 0 || leftIndex === rightIndex) return null;
  const leftWrist = landmarks[leftIndex][0];
  const rightWrist = landmarks[rightIndex][0];
  if (!leftWrist || !rightWrist) return null;
  const dx = rightWrist.x - leftWrist.x;
  const dy = Math.abs(rightWrist.y - leftWrist.y);
  if (dx > 0.04 && dx < 0.55 && dy < 0.25) {
    return { gesture: "arms-crossed", confidence: Math.min(0.95, 0.78 + Math.min(0.12, dx * 0.4) + (minScore - 0.65) * 0.15) };
  }
  return null;
}

/** Loads MediaPipe once and emits transition-only gesture detections plus the hand-heart position. */
export async function startHandGestureTracking(
  video: HTMLVideoElement,
  onHeart: (position: HeartGesturePosition | null) => void,
  onStatus: (status: HandTrackingStatus, message?: string) => void,
  mirrorOutput = true,
  onDetection?: (gesture: RecognizedHandGesture, confidence: number) => void,
  getMouthAnchor?: () => { x: number; y: number; width: number } | null,
  onKamehameha?: (pose: GenkidamaHandsPose | null) => void,
  onArmLandmarks?: (points: Array<{ x: number; y: number; radius: number }>) => void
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
    if (rule.trigger.kind === "hand-gesture") {
      gestureThresholds.set(rule.trigger.gesture, rule.minimumConfidence);
    }
  }
  const gestureState = new Map<RecognizedHandGesture, { onFrames: number; offFrames: number; active: boolean; confidence: number }>([
    ["thumbs-up", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }],
    ["thumbs-down", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }],
    ["victory-sign", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }],
    ["hand-over-mouth", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }],
    ["arms-crossed", { onFrames: 0, offFrames: 0, active: false, confidence: 0 }]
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
          const genkidamaHands = detectGenkidamaHands(result.landmarks, mirrorOutput);
          const detectedHeart = genkidamaHands?.raisedAboveHead ? null : findHeartGesture(result.landmarks, mirrorOutput);
          if (detectedHeart) {
            lastHeartAt = now;
            smoothed = smoothed ? {
              x: smoothed.x * 0.58 + detectedHeart.x * 0.42,
              y: smoothed.y * 0.58 + detectedHeart.y * 0.42,
              size: smoothed.size * 0.7 + detectedHeart.size * 0.3
            } : detectedHeart;
            onHeart(smoothed);
          } else if (genkidamaHands?.raisedAboveHead || now - lastHeartAt > 180) {
            smoothed = null;
            onHeart(null);
          }

          onKamehameha?.(detectedHeart ? null : genkidamaHands);

          if (onArmLandmarks) {
            const armPoints: Array<{ x: number; y: number; radius: number }> = [];
            for (const hand of result.landmarks) {
              if (hand.length < 13) continue;
              const handSize = Math.max(0.05, distance(hand[0], hand[9]));
              armPoints.push({ x: hand[0].x, y: hand[0].y, radius: handSize * 0.78 });
              armPoints.push({ x: hand[9].x, y: hand[9].y, radius: handSize * 0.88 });
              armPoints.push({ x: hand[12].x, y: hand[12].y, radius: handSize * 0.55 });
            }
            onArmLandmarks(armPoints);
          }

          const classifications = result.landmarks.map(classifyHandGesture).filter((item): item is NonNullable<typeof item> => Boolean(item));
          const crossed = classifyTwoHandCrossed(result.landmarks, result.handednesses);
          if (crossed) classifications.push(crossed);
          const handOverMouth = crossed ? null : classifyHandOverMouth(result.landmarks, getMouthAnchor?.(), mirrorOutput);
          if (handOverMouth) classifications.push(handOverMouth);
          for (const gesture of ["thumbs-up", "thumbs-down", "victory-sign", "hand-over-mouth", "arms-crossed"] as const) {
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
    onKamehameha?.(null);
    onArmLandmarks?.([]);
  };
}
