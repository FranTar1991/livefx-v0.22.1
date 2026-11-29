import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import type { DetectionSettings, EffectDefinition, GenkidamaSettings, LiveEvent, SaiyanHairCalibration } from "../shared/contracts";
import { getDetectionRulesFor } from "../shared/detection-config";
import { DemonFaceOverlay, mapDemonFeature } from "../effects/demon-transformation/demon-face-overlay";
import { SaiyanFaceOverlay } from "../effects/super-saiyan/saiyan-face-overlay";
import { SaiyanAuraOverlay } from "../effects/super-saiyan/saiyan-aura-overlay";
import { GenkidamaOverlay, type GenkidamaEnergyContribution } from "../effects/super-saiyan/genkidama-overlay";
import { EffectOverlay } from "./components/effect-overlay";
import { FacialReactionOverlay } from "./components/facial-reaction-overlay";
import { HeadViewerOverlay, type HeadViewerInfo } from "./components/head-viewer-overlay";
import { startDemonFaceTracking, type DemonFacePose, type DemonTrackingStatus } from "./services/demon-face-tracker";
import { startHandGestureTracking, type HeartGesturePosition, type HandTrackingStatus, type GenkidamaHandsPose } from "./services/hand-gesture-tracker";
import { enumerateCameraDevices, openCameraStream, requestStandardWideAngle, watchCameraDeviceChanges } from "./services/camera-device-service";
import { CommentSpeechService } from "../modules/speech/comment-speech-service";
import "./styles.css";

type CameraState = "idle" | "starting" | "connected" | "error";

function mapCameraPoint(x: number, y: number, video: HTMLVideoElement, zoom: number) {
  const bounds = video.getBoundingClientRect();
  const layoutWidth = video.clientWidth || bounds.width;
  const layoutHeight = video.clientHeight || bounds.height;
  const sourceWidth = video.videoWidth || 16;
  const sourceHeight = video.videoHeight || 9;
  // The portrait output is a 9:16 viewport. Use cover geometry so every
  // source fills the portrait frame like a native vertical phone recording.
  const fit = Math.max(layoutWidth / sourceWidth, layoutHeight / sourceHeight);
  const displayWidth = sourceWidth * fit * zoom;
  const displayHeight = sourceHeight * fit * zoom;
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  return {
    left: centerX - displayWidth / 2 + x * displayWidth,
    top: centerY - displayHeight / 2 + y * displayHeight
  };
}

type ActiveVisualEffect = { definition: EffectDefinition; triggerId: string };

function EffectsOutput() {
  const [activeEffects, setActiveEffects] = useState<ActiveVisualEffect[]>([]);
  const activeEffectsRef = useRef<ActiveVisualEffect[]>([]);
  const effectTimersRef = useRef<Map<string, number>>(new Map());
  const [detectionSettings, setDetectionSettings] = useState<DetectionSettings>({ voice: false, facial: false, gesture: false });
  const detectionSettingsRef = useRef(detectionSettings);
  detectionSettingsRef.current = detectionSettings;
  const effectDefinitionsRef = useRef<Map<string, EffectDefinition>>(new Map());
  const [viewers, setViewers] = useState<Array<{ id: string; username: string; avatarUrl?: string }>>([]);
  const [headViewer, setHeadViewer] = useState<HeadViewerInfo | null>(null);
  const headViewerRef = useRef<HeadViewerInfo | null>(null);
  headViewerRef.current = headViewer;
  const headViewerTimerRef = useRef<number | null>(null);
  const [heartPosition, setHeartPosition] = useState<HeartGesturePosition | null>(null);
  const heartGestureActiveRef = useRef(false);
  const [trackingStatus, setTrackingStatus] = useState<HandTrackingStatus>("loading");
  const [trackingMessage, setTrackingMessage] = useState("Waiting for camera…");
  const [demonPose, setDemonPose] = useState<DemonFacePose | null>(null);
  const demonPoseRef = useRef<DemonFacePose | null>(null);
  demonPoseRef.current = demonPose;
  const [demonTrackingStatus, setDemonTrackingStatus] = useState<DemonTrackingStatus>("loading");
  const [demonTrackingMessage, setDemonTrackingMessage] = useState("");
  const [hairCalibration, setHairCalibration] = useState<SaiyanHairCalibration>({ scale: 1.0, offsetX: 0, offsetY: 0, depth: 0, rotationDeg: 0 });
  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [cameraError, setCameraError] = useState("");
  const [cameraZoom, setCameraZoom] = useState(1.0);
  const [cameraIsIphone, setCameraIsIphone] = useState(false);
  const [cameraWideAngleApplied, setCameraWideAngleApplied] = useState(false);
  const [cameraFrameOrientation, setCameraFrameOrientation] = useState<"portrait" | "landscape" | "unknown">("unknown");
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraZoomRef = useRef(cameraZoom);
  cameraZoomRef.current = cameraZoom;
  const cameraMirrorRef = useRef(true);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraStartingRef = useRef(false);
  const sessionRunningRef = useRef(false);
  const cameraDeviceChangeCleanupRef = useRef<(() => void) | null>(null);
  const cameraRequestRef = useRef(0);
  const trackingCleanupRef = useRef<(() => void) | null>(null);
  const demonTrackingCleanupRef = useRef<(() => void) | null>(null);
  const demonTrackingStartingRef = useRef(false);
  const demonTrackingRequestRef = useRef(0);
  const commentSpeechRef = useRef<CommentSpeechService | null>(null);
  const [genkidamaHands, setGenkidamaHands] = useState<GenkidamaHandsPose | null>(null);
  const [genkidamaSettings, setGenkidamaSettings] = useState<GenkidamaSettings>({ requiredComments: 10, attackVideoPath: null });
  const [genkidamaEnergy, setGenkidamaEnergy] = useState<GenkidamaEnergyContribution | null>(null);
  const genkidamaActiveRef = useRef(false);

  function stopDemonTracking() {
    demonTrackingRequestRef.current += 1;
    demonTrackingStartingRef.current = false;
    demonTrackingCleanupRef.current?.();
    demonTrackingCleanupRef.current = null;
    setDemonPose(null);
    setDemonTrackingStatus("loading");
    setDemonTrackingMessage("");
  }

  async function startDemonTracking() {
    const faceEffectNeeded = activeEffectsRef.current.some(item => item.definition.tracking?.face || item.definition.visual === "demon");
    const faceNeeded = detectionSettingsRef.current.facial || detectionSettingsRef.current.gesture || faceEffectNeeded || Boolean(headViewerRef.current);
    if (!streamRef.current || !videoRef.current || !faceNeeded || demonTrackingCleanupRef.current || demonTrackingStartingRef.current) return;
    demonTrackingStartingRef.current = true;
    const requestId = ++demonTrackingRequestRef.current;
    try {
      const cleanup = await startDemonFaceTracking(
        videoRef.current,
        setDemonPose,
        (status, message) => {
          if (requestId !== demonTrackingRequestRef.current) return;
          setDemonTrackingStatus(status);
          setDemonTrackingMessage(message ?? "");
        },
        cameraMirrorRef.current,
        (expression, confidence) => {
          if (!detectionSettingsRef.current.facial) return;
          const rule = getDetectionRulesFor("facial").find(candidate =>
            candidate.trigger.kind === "facial-expression" && candidate.trigger.expression === expression
          );
          if (!rule) return;
          void window.livefx.notifyDetection(rule.id, confidence, `face:${expression}:${Date.now()}`).catch(error => console.warn("[LiveFX] Could not publish facial detection:", error));
        }
      );
      const stillNeeded = detectionSettingsRef.current.facial || detectionSettingsRef.current.gesture || activeEffectsRef.current.some(item => item.definition.tracking?.face || item.definition.visual === "demon") || Boolean(headViewerRef.current);
      if (requestId !== demonTrackingRequestRef.current || !stillNeeded) {
        cleanup();
      } else {
        demonTrackingCleanupRef.current = cleanup;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setDemonTrackingStatus("error");
      setDemonTrackingMessage(message);
      console.error("[LiveFX] Could not start demon face tracking:", error);
    } finally {
      if (requestId === demonTrackingRequestRef.current) demonTrackingStartingRef.current = false;
    }
  }

  async function startCamera() {
    if (streamRef.current || cameraStartingRef.current) return;
    cameraStartingRef.current = true;
    const requestId = ++cameraRequestRef.current;
    setCameraState("starting");
    setCameraError("");
    try {
      const selectedDeviceId = await window.livefx.getCameraDevice();
      let knownDevices = await window.livefx.getCameraDevices();
      let selectedCamera = knownDevices.find(device => device.deviceId === selectedDeviceId);
      if (selectedDeviceId && !selectedCamera) {
        // Re-enumerate locally in case macOS has just exposed a newly connected
        // Continuity Camera device that has not yet been published to main.
        knownDevices = await enumerateCameraDevices();
        selectedCamera = knownDevices.find(device => device.deviceId === selectedDeviceId);
      }
      const isIphoneCamera = selectedCamera?.source === "iphone-continuity";
      // The iPhone Continuity Camera uses its rear camera, so preserve the
      // camera's natural (unmirrored) orientation. Mac front cameras remain
      // mirrored, matching the existing preview behavior.
      cameraMirrorRef.current = !isIphoneCamera;
      const stream = await openCameraStream(selectedDeviceId, isIphoneCamera);
      const cameraTrack = stream.getVideoTracks()[0];
      const wideAngleApplied = isIphoneCamera && cameraTrack
        ? await requestStandardWideAngle(cameraTrack)
        : false;
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      setCameraWideAngleApplied(wideAngleApplied);
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      setCameraIsIphone(isIphoneCamera);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const initialTrackSettings = cameraTrack?.getSettings();
      const initialWidth = initialTrackSettings?.width ?? videoRef.current?.videoWidth ?? 0;
      const initialHeight = initialTrackSettings?.height ?? videoRef.current?.videoHeight ?? 0;
      setCameraFrameOrientation(initialWidth > 0 && initialHeight > 0
        ? initialHeight >= initialWidth ? "portrait" : "landscape"
        : "unknown");
      if (isIphoneCamera && initialWidth > initialHeight) {
        console.info("[LiveFX] Continuity Camera is exposing its native landscape format. The TikTok output uses a centered 9:16 crop of the native feed; rotate the iPhone upright for the most natural portrait framing.");
      }
      const publishCameraDevices = async () => {
        try {
          const devices = await enumerateCameraDevices();
          await window.livefx.publishCameraDevices(devices);
        } catch (error) {
          console.warn("[LiveFX] Could not enumerate camera devices:", error);
        }
      };
      await publishCameraDevices();
      cameraDeviceChangeCleanupRef.current?.();
      cameraDeviceChangeCleanupRef.current = watchCameraDeviceChanges(() => void publishCameraDevices());
      cameraTrack?.addEventListener("ended", () => {
        if (requestId !== cameraRequestRef.current) return;
        stopCamera();
        setCameraError("The selected camera disconnected. Reconnect it or choose another camera in the Control Panel.");
        setCameraState("error");
      }, { once: true });
      setCameraState("connected");
      const cameraVideo = videoRef.current;
      if (!cameraVideo) throw new Error("The camera preview element is unavailable.");
      const cleanupTracking = await startHandGestureTracking(
        cameraVideo,
        position => {
          const suppressHeart = genkidamaActiveRef.current;
          setHeartPosition(suppressHeart ? null : position);
          if (position && !suppressHeart && !heartGestureActiveRef.current) {
            heartGestureActiveRef.current = true;
            void window.livefx.notifyHeartGesture().catch(error => console.warn("[LiveFX] Could not notify heart gesture:", error));
          } else if (!position || suppressHeart) {
            heartGestureActiveRef.current = false;
          }
        },
        (status: HandTrackingStatus, message?: string) => {
          setTrackingStatus(status);
          setTrackingMessage(message ?? "");
        },
        cameraMirrorRef.current,
        (gesture, confidence) => {
          if (!detectionSettingsRef.current.gesture) return;
          const rule = getDetectionRulesFor("gesture").find(candidate =>
            candidate.trigger.kind === "hand-gesture" && candidate.trigger.gesture === gesture
          );
          if (!rule) return;
          void window.livefx.notifyDetection(rule.id, confidence, `hand:${gesture}:${Date.now()}`).catch(error => console.warn("[LiveFX] Could not publish hand gesture detection:", error));
        },
        () => demonPoseRef.current?.mouth ?? null,
        pose => {
          if (activeEffectsRef.current.some(item => item.definition.visual === "super-saiyan")) {
            setGenkidamaHands(pose);
          }
        }
      );
      if (requestId === cameraRequestRef.current) trackingCleanupRef.current = cleanupTracking;
      else cleanupTracking();
    } catch (error) {
      if (requestId !== cameraRequestRef.current) return;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      const errorName = error instanceof DOMException ? error.name : "";
      const message = errorName === "OverconstrainedError" || errorName === "NotFoundError"
        ? "The selected camera is unavailable. Reconnect the iPhone or choose System default camera in the Control Panel."
        : error instanceof Error ? error.message : String(error);
      setCameraError(message);
      setCameraState("error");
      console.error("[LiveFX] Camera initialization failed:", error);
    } finally {
      if (requestId === cameraRequestRef.current) cameraStartingRef.current = false;
    }
  }

  function stopCamera() {
    cameraRequestRef.current += 1;
    cameraStartingRef.current = false;
    trackingCleanupRef.current?.();
    trackingCleanupRef.current = null;
    cameraDeviceChangeCleanupRef.current?.();
    cameraDeviceChangeCleanupRef.current = null;
    stopDemonTracking();
    setHeartPosition(null);
    heartGestureActiveRef.current = false;
    setTrackingStatus("loading");
    setTrackingMessage("Waiting for camera…");
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraIsIphone(false);
    cameraMirrorRef.current = true;
    setCameraFrameOrientation("unknown");
    setCameraState("idle");
    setCameraWideAngleApplied(false);
  }

  function removeActiveEffect(triggerId: string) {
    const timer = effectTimersRef.current.get(triggerId);
    if (timer !== undefined) window.clearTimeout(timer);
    effectTimersRef.current.delete(triggerId);
    const next = activeEffectsRef.current.filter(item => item.triggerId !== triggerId);
    activeEffectsRef.current = next;
    setActiveEffects(next);
  }

  function showEffect(event: Extract<LiveEvent, { type: "effect.triggered" }>, definition: EffectDefinition) {
    // Re-triggering the same effect restarts that visual layer without affecting
    // unrelated active effects. Different indefinite effects can coexist.
    const previous = activeEffectsRef.current.filter(item => item.definition.id === definition.id);
    for (const item of previous) removeActiveEffect(item.triggerId);
    const active = { definition, triggerId: event.triggerId };
    const next = [...activeEffectsRef.current, active];
    activeEffectsRef.current = next;
    setActiveEffects(next);

    if (event.durationMs !== null) {
      const timer = window.setTimeout(() => removeActiveEffect(event.triggerId), Math.max(0, event.durationMs ?? definition.durationMs ?? 0));
      effectTimersRef.current.set(event.triggerId, timer);
    }
  }

  useEffect(() => {
    void window.livefx.getCameraZoom().then(setCameraZoom).catch(error => console.warn("[LiveFX] Could not read camera zoom:", error));
    const unsubscribeZoom = window.livefx.onCameraZoomChanged(setCameraZoom);
    const unsubscribeCamera = window.livefx.onCameraDeviceChanged(() => {
      if (!sessionRunningRef.current) return;
      stopCamera();
      void startCamera();
    });
    return () => {
      unsubscribeZoom();
      unsubscribeCamera();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void window.livefx.getDetectionSettings().then(settings => { if (!cancelled) setDetectionSettings(settings); })
      .catch(error => console.warn("[LiveFX] Could not load detection settings:", error));
    const unsubscribe = window.livefx.onDetectionSettingsChanged(settings => setDetectionSettings(settings));
    void window.livefx.getHairCalibration().then(cal => { if (!cancelled) setHairCalibration(cal); }).catch(() => undefined);
    const unsubscribeHair = window.livefx.onHairCalibrationChanged(cal => setHairCalibration(cal));
    return () => { cancelled = true; unsubscribe(); unsubscribeHair(); };
  }, []);

  useEffect(() => {
    if (cameraState !== "connected") return;
    const faceEffectNeeded = activeEffects.some(item => item.definition.tracking?.face || item.definition.visual === "demon");
    if (detectionSettings.facial || detectionSettings.gesture || faceEffectNeeded || Boolean(headViewer)) void startDemonTracking();
    else stopDemonTracking();
  }, [cameraState, detectionSettings.facial, detectionSettings.gesture, Boolean(headViewer), activeEffects.map(item => item.triggerId).join("|")]);

  useEffect(() => {
    const refresh = async () => {
      try {
        const devices = await enumerateCameraDevices();
        await window.livefx.publishCameraDevices(devices);
      } catch (error) {
        console.warn("[LiveFX] Camera refresh failed:", error);
      }
    };
    const unsubscribeRefresh = window.livefx.onCameraDevicesRefresh(() => void refresh());
    return unsubscribeRefresh;
  }, []);

  useEffect(() => {
    const service = new CommentSpeechService(
      voices => {
        void window.livefx.publishSpeechVoices(voices).catch(error => {
          console.warn("[LiveFX] Could not publish system speech voices:", error);
        });
      },
      message => {
        void window.livefx.publishSpeechStatus(message).catch(error => {
          console.warn("[LiveFX] Could not publish speech status:", error);
        });
      }
    );
    commentSpeechRef.current = service;

    void window.livefx.getSpeechSettings().then(settings => service.setSettings(settings)).catch(error => {
      console.error("[LiveFX] Could not load comment speech settings:", error);
    });
    const unsubscribeSettings = window.livefx.onSpeechSettingsChanged(settings => service.setSettings(settings));
    const unsubscribeTest = window.livefx.onSpeechTest(() => service.speakPreview());

    return () => {
      unsubscribeSettings();
      unsubscribeTest();
      service.dispose();
      if (commentSpeechRef.current === service) commentSpeechRef.current = null;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    window.livefx.listEffects().then(definitions => {
      if (!disposed) effectDefinitionsRef.current = new Map(definitions.map(definition => [definition.id, definition]));
    }).catch(error => console.error("[LiveFX] Could not load effect definitions:", error));
    window.livefx.getSessionStatus().then(result => {
      if (disposed) return;
      sessionRunningRef.current = result.status === "running";
      if (sessionRunningRef.current) void startCamera();
    }).catch(error => console.error("[LiveFX] Could not read session status:", error));

    window.livefx.getHairCalibration().then(setHairCalibration).catch(() => undefined);
    const unsubscribeHairCalibration = window.livefx.onHairCalibrationChanged(setHairCalibration);
    window.livefx.getGenkidamaSettings().then(setGenkidamaSettings).catch(() => undefined);
    const unsubscribeGenkidamaSettings = window.livefx.onGenkidamaSettingsChanged(setGenkidamaSettings);
    const unsubscribe = window.livefx.onLiveEvent((event: LiveEvent) => {
      if (event.type === "comment.received" && sessionRunningRef.current) {
        commentSpeechRef.current?.enqueueComment(event.username, event.comment, event.at);
        setGenkidamaEnergy({
          id: `comment:${event.username}:${event.at}:${Math.random().toString(36).slice(2, 7)}`,
          amount: 1,
          source: "comment",
          username: event.username,
          avatarUrl: event.avatarUrl
        });
      }
      if (event.type === "effect.stopped") {
        removeActiveEffect(event.triggerId);
      }
      if (event.type === "effect.triggered") {
        const definition = effectDefinitionsRef.current.get(event.effectId);
        if (definition) {
          showEffect(event, definition);
        } else {
          void window.livefx.listEffects().then(definitions => {
            effectDefinitionsRef.current = new Map(definitions.map(item => [item.id, item]));
            const loadedDefinition = effectDefinitionsRef.current.get(event.effectId);
            if (loadedDefinition) showEffect(event, loadedDefinition);
            else console.warn(`[LiveFX] No renderer definition registered for effect: ${event.effectId}`);
          }).catch(error => console.error("[LiveFX] Could not resolve effect definition:", error));
        }
      }
      if (event.type === "viewer.joined") {
        const viewer = { id: `${event.username}-${event.at}`, username: event.username, avatarUrl: event.avatarUrl };
        setViewers(current => [viewer, ...current].slice(0, 5));
        window.setTimeout(() => setViewers(current => current.filter(item => item.id !== viewer.id)), 5000);
        if (!genkidamaActiveRef.current) {
          if (headViewerTimerRef.current !== null) window.clearTimeout(headViewerTimerRef.current);
          setHeadViewer(viewer);
          headViewerTimerRef.current = window.setTimeout(() => {
            setHeadViewer(current => (current?.id === viewer.id ? null : current));
            headViewerTimerRef.current = null;
          }, 3500);
        }
      }
      if (event.type === "system.message" && event.message.includes("session started")) {
        sessionRunningRef.current = true;
        void startCamera();
      }
      if (event.type === "system.message" && event.message.includes("session stopped")) {
        sessionRunningRef.current = false;
        commentSpeechRef.current?.stopPlayback();
        if (headViewerTimerRef.current !== null) {
          window.clearTimeout(headViewerTimerRef.current);
          headViewerTimerRef.current = null;
        }
        setHeadViewer(null);
        for (const timer of effectTimersRef.current.values()) window.clearTimeout(timer);
        effectTimersRef.current.clear();
        activeEffectsRef.current = [];
        setActiveEffects([]);
        stopCamera();
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
      unsubscribeHairCalibration();
      unsubscribeGenkidamaSettings();
      cameraRequestRef.current += 1;
      demonTrackingRequestRef.current += 1;
      cameraStartingRef.current = false;
      demonTrackingStartingRef.current = false;
      trackingCleanupRef.current?.();
      trackingCleanupRef.current = null;
      cameraDeviceChangeCleanupRef.current?.();
      cameraDeviceChangeCleanupRef.current = null;
      demonTrackingCleanupRef.current?.();
      demonTrackingCleanupRef.current = null;
      for (const timer of effectTimersRef.current.values()) window.clearTimeout(timer);
      effectTimersRef.current.clear();
      if (headViewerTimerRef.current !== null) {
        window.clearTimeout(headViewerTimerRef.current);
        headViewerTimerRef.current = null;
      }
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    };
  }, []);

  const video = videoRef.current;
  const heartScreenPoint = heartPosition && video ? mapCameraPoint(heartPosition.x / 100, heartPosition.y / 100, video, cameraZoom) : null;
  const demonFeatures = demonPose && video ? {
    leftEye: mapDemonFeature(demonPose.leftEye, video, cameraZoom),
    rightEye: mapDemonFeature(demonPose.rightEye, video, cameraZoom),
    leftHorn: mapDemonFeature(demonPose.leftHorn, video, cameraZoom),
    rightHorn: mapDemonFeature(demonPose.rightHorn, video, cameraZoom)
  } : null;
  const facialReactionFeatures = demonPose && video ? {
    leftEye: mapDemonFeature(demonPose.leftEye, video, cameraZoom),
    rightEye: mapDemonFeature(demonPose.rightEye, video, cameraZoom),
    mouth: mapDemonFeature(demonPose.mouth, video, cameraZoom)
  } : null;
  const headViewerAnchor = demonPose && video ? mapDemonFeature(demonPose.headTop, video, cameraZoom) : null;
  const saiyanFeatures = demonPose && video ? {
    leftEye: mapDemonFeature(demonPose.leftEye, video, cameraZoom),
    rightEye: mapDemonFeature(demonPose.rightEye, video, cameraZoom),
    headTop: mapDemonFeature(demonPose.headTop, video, cameraZoom),
    hairAnchor: mapDemonFeature(demonPose.hairAnchor, video, cameraZoom),
    leftBrow: mapDemonFeature(demonPose.leftBrow, video, cameraZoom),
    rightBrow: mapDemonFeature(demonPose.rightBrow, video, cameraZoom),
    rotation: demonPose.rotation,
    eyeContours: demonPose.eyeContours ? {
      left: demonPose.eyeContours.left.map(pt => mapDemonFeature({ x: pt.x, y: pt.y, width: 0 }, video, cameraZoom)),
      right: demonPose.eyeContours.right.map(pt => mapDemonFeature({ x: pt.x, y: pt.y, width: 0 }, video, cameraZoom)),
      leftIrisRadius: mapDemonFeature({ x: 0, y: 0, width: demonPose.eyeContours.leftIrisRadius }, video, cameraZoom).width,
      rightIrisRadius: mapDemonFeature({ x: 0, y: 0, width: demonPose.eyeContours.rightIrisRadius }, video, cameraZoom).width
    } : undefined
  } : null;
  const happyReactionActive = activeEffects.some(item => item.definition.visual === "happy");
  const sadReactionActive = activeEffects.some(item => item.definition.visual === "sad");
  const demonActive = activeEffects.some(item => item.definition.visual === "demon");
  const superSaiyanActive = activeEffects.some(item => item.definition.visual === "super-saiyan");
  const iphoneCameraClass = cameraIsIphone ? "iphone-camera" : "";

  const activeThemes = activeEffects.map(item => `theme-${item.definition.visual}`).join(" ");

  return <main className={`output-screen portrait-output ${activeThemes}`}>
    <video ref={videoRef} className={`camera-feed ${iphoneCameraClass}`} autoPlay muted playsInline style={{ "--camera-zoom": cameraZoom, "--camera-mirror": cameraIsIphone ? 1 : -1 } as CSSProperties} />
    <div className="output-label">LIVEFX · CLEAN OUTPUT</div>
    <div className={`tracking-status ${trackingStatus}`} title={trackingMessage}>
      {trackingStatus === "ready" ? "HAND TRACKING READY" : trackingStatus === "error" ? "HAND TRACKING UNAVAILABLE" : "LOADING HAND TRACKING…"}
    </div>
    {trackingStatus === "ready" && <div className="tracking-hint">MAKE A HEART: JOIN BOTH INDEX FINGERS ABOVE YOUR THUMBS · SOUND ENABLED</div>}
    <div className={`camera-status ${cameraState}`}>
      {cameraState === "connected"
        ? cameraIsIphone
          ? `IPHONE · ${cameraWideAngleApplied ? "1× WIDE" : "WIDE CAMERA"} · ${cameraFrameOrientation === "portrait" ? "PORTRAIT" : cameraFrameOrientation === "landscape" ? "LANDSCAPE FEED" : "LIVE"}`
          : "CAMERA LIVE"
        : cameraState === "starting" ? "STARTING CAMERA…" : cameraState === "error" ? "CAMERA ERROR" : "CAMERA STANDBY"}
    </div>
    {demonActive && <div className={`demon-tracking-status ${demonTrackingStatus}`} title={demonTrackingMessage}>
      {demonTrackingStatus === "ready" ? "DEMON FACE TRACKING" : demonTrackingStatus === "error" ? "FACE TRACKING ERROR" : "LOADING FACE TRACKING…"}
    </div>}
    {cameraState !== "connected" && <div className="camera-placeholder">
      <div className="camera-icon">◎</div>
      <h1>{cameraState === "error" ? "Camera unavailable" : cameraState === "starting" ? "Starting camera…" : "Camera standby"}</h1>
      <p>{cameraError || (cameraState === "idle" ? "Start the LiveFX session to activate your webcam." : "Waiting for macOS camera permission…")}</p>
      {cameraState === "error" && <button className="camera-retry" onClick={() => void startCamera()}>Try camera again</button>}
    </div>}
    <div className="viewer-stack">{viewers.map(viewer => <div className="viewer-chip" key={viewer.id}>
      {viewer.avatarUrl ? <img className="avatar" src={viewer.avatarUrl} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} /> : <span className="avatar">{viewer.username.slice(0, 1).toUpperCase()}</span>}
      {viewer.username}
    </div>)}</div>
    {heartPosition && heartScreenPoint && <div className="hand-heart" style={{ left: `${heartScreenPoint.left}px`, top: `${heartScreenPoint.top}px`, fontSize: `${heartPosition.size}px` }} aria-label="Heart hand gesture detected">
      <span className="hand-heart-symbol">♥</span><span className="hand-heart-sparkle sparkle-one">✦</span><span className="hand-heart-sparkle sparkle-two">✧</span><span className="hand-heart-sparkle sparkle-three">✦</span>
    </div>}
    {activeEffects.map(item => <EffectOverlay key={item.triggerId} effect={item.definition} triggerId={item.triggerId} />)}
    <DemonFaceOverlay features={demonFeatures} active={demonActive} />
    <SaiyanAuraOverlay
      active={superSaiyanActive}
      videoRef={videoRef}
      getZoom={() => cameraZoomRef.current}
      mirrorOutput={cameraMirrorRef.current}
      getFaceExclusion={() => {
        const pose = demonPoseRef.current;
        const vid = videoRef.current;
        if (!pose || !vid) return null;
        const eyeMidX = (pose.leftEye.x + pose.rightEye.x) / 2;
        const eyeMidY = (pose.leftEye.y + pose.rightEye.y) / 2;
        const center = mapDemonFeature({ x: eyeMidX, y: eyeMidY * 0.65 + pose.mouth.y * 0.35, width: pose.hairAnchor.width }, vid, cameraZoomRef.current);
        return { left: center.left, top: center.top, radius: Math.max(48, center.width * 0.72) };
      }}
    />
    <SaiyanFaceOverlay features={saiyanFeatures} calibration={hairCalibration} active={superSaiyanActive} />
    <GenkidamaOverlay
      active={superSaiyanActive}
      hands={genkidamaHands}
      settings={genkidamaSettings}
      energyContribution={genkidamaEnergy}
      onGoalReached={() => undefined}
      onStateChange={state => {
        const isActive = state !== "IDLE";
        genkidamaActiveRef.current = isActive;
        if (isActive) {
          setHeartPosition(null);
          heartGestureActiveRef.current = false;
          if (headViewerTimerRef.current !== null) {
            window.clearTimeout(headViewerTimerRef.current);
            headViewerTimerRef.current = null;
          }
          setHeadViewer(null);
        }
        void window.livefx.publishGenkidamaState(state);
      }}
      onAttackVideoStateChange={playing => void window.livefx.setSaiyanAudioSuppressed(playing)}
    />
    <FacialReactionOverlay features={facialReactionFeatures} happy={happyReactionActive} sad={sadReactionActive} />
    <HeadViewerOverlay anchor={headViewerAnchor} viewer={headViewer} />
  </main>;
}
createRoot(document.getElementById("root")!).render(<EffectsOutput />);
