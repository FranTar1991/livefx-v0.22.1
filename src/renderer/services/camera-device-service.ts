import type { CameraDeviceInfo } from "../../shared/contracts";

/**
 * Enumerates the video inputs exposed by macOS/Chromium. Continuity Camera is
 * surfaced by macOS as an ordinary video input, so no iPhone-specific
 * networking or companion app is required.
 */
export async function enumerateCameraDevices(): Promise<CameraDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    throw new Error("This system does not expose camera device enumeration.");
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter(device => device.kind === "videoinput" && device.deviceId && device.deviceId !== "default")
    .map((device, index) => {
      const label = device.label.trim() || `Camera ${index + 1}`;
      const normalizedLabel = label.toLowerCase();
      const source = normalizedLabel.includes("iphone") || normalizedLabel.includes("continuity")
        ? "iphone-continuity" as const
        : "camera" as const;
      return { deviceId: device.deviceId, label, source };
    });
}

/**
 * Opens the selected camera without requesting microphone access.
 *
 * Continuity Camera exposes the iPhone's rear-facing wide-angle camera as a
 * single macOS video input. Do not force a 9:16 crop at capture time: Chromium's
 * crop-and-scale mode can take a very narrow center slice of the native feed,
 * making the image look like a macro/telephoto lens. Keep the iPhone's native
 * format and compose it into LiveFX's portrait canvas in the renderer instead.
 */
export async function openCameraStream(deviceId: string | null, preserveNativeFormat = false): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access is unavailable. Check macOS privacy settings and restart LiveFX.");
  }

  const deviceConstraint: MediaTrackConstraints = deviceId
    ? { deviceId: { exact: deviceId } }
    : { facingMode: "user" };

  // Let Continuity Camera negotiate the sensor's native orientation and aspect
  // ratio. For ordinary Mac webcams, keep the existing 1080p landscape target.
  const framingConstraint: MediaTrackConstraints = preserveNativeFormat
    ? { frameRate: { ideal: 30 } }
    : {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      };

  return navigator.mediaDevices.getUserMedia({
    video: { ...deviceConstraint, ...framingConstraint },
    audio: false
  });
}

/**
 * Requests the optical 1x position when the exposed camera track supports a
 * native zoom constraint. Continuity Camera normally exposes Apple's wide
 * camera without this control, so failure/unsupported capability is harmless.
 * LiveFX's own 50–150% framing slider remains a separate software crop.
 */
export async function requestStandardWideAngle(track: MediaStreamTrack): Promise<boolean> {
  if (typeof track.getCapabilities !== "function") return false;

  try {
    type ZoomRange = { min: number; max: number; step?: number };
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & { zoom?: ZoomRange };
    const zoom = capabilities.zoom;
    if (!zoom || zoom.min > 1 || zoom.max < 1) return false;

    const oneXConstraint = { advanced: [{ zoom: 1 }] } as unknown as MediaTrackConstraints;
    await track.applyConstraints(oneXConstraint);
    const settings = track.getSettings() as MediaTrackSettings & { zoom?: number };
    return settings.zoom === undefined || Math.abs(settings.zoom - 1) < 0.05;
  } catch (error) {
    console.info("[LiveFX] This camera does not expose a controllable 1x zoom setting; keeping its native wide-camera feed.", error);
    return false;
  }
}

export function watchCameraDeviceChanges(onChange: () => void): () => void {
  if (!navigator.mediaDevices?.addEventListener) return () => undefined;
  const handler = () => onChange();
  navigator.mediaDevices.addEventListener("devicechange", handler);
  return () => navigator.mediaDevices.removeEventListener("devicechange", handler);
}
