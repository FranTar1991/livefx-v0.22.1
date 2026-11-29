import React, { useEffect, useRef, useState } from "react";
import type { GenkidamaSettings, GenkidamaState } from "../../shared/contracts";
import type { GenkidamaHandsPose } from "../../renderer/services/hand-gesture-tracker";

const DEFAULT_ATTACK_VIDEO_URL = new URL("./assets/genkidama-attack-default.mp4", import.meta.url).href;
const GENKIDAMA_CHARGE_LOOP_URL = new URL("./assets/genkidama-charge-loop.mp3", import.meta.url).href;
const GENKIDAMA_READY_URL = new URL("./assets/genkidama-ready.mp3", import.meta.url).href;
const GENKIDAMA_CHARGE_GAIN = 0.06;

export type { GenkidamaState };

export interface GenkidamaEnergyContribution {
  id: string;
  amount: number;
  source: "comment" | "gift";
  username?: string;
  avatarUrl?: string;
  originX?: number;
  originY?: number;
}

export interface GenkidamaOverlayProps {
  active: boolean;
  hands: GenkidamaHandsPose | null;
  settings: GenkidamaSettings;
  energyContribution: GenkidamaEnergyContribution | null;
  onGoalReached: () => void;
  onStateChange?: (state: GenkidamaState) => void;
  onAttackVideoStateChange?: (playing: boolean) => void;
}

interface FlyingOrb {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  progress: number;
  speed: number;
  size: number;
  avatarUrl?: string;
  initial: string;
}

interface EnergyRipple {
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface SwirlParticle {
  angle: number;
  orbitFactor: number;
  speed: number;
  size: number;
  white: boolean;
}

const MAX_FLYING_ORBS = 24;
const FORWARD_SURGE_MS = 550;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function drawElectricArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  intensity: number
): void {
  ctx.save();
  ctx.beginPath();
  const steps = 5;
  let px = cx + Math.cos(angle) * (radius * 0.55);
  let py = cy + Math.sin(angle) * (radius * 0.55);
  ctx.moveTo(px, py);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const jitter = (Math.random() - 0.5) * radius * 0.38;
    const r = radius * (0.55 + t * 0.85);
    const a = angle + jitter / Math.max(20, radius);
    px = cx + Math.cos(a) * r;
    py = cy + Math.sin(a) * r;
    ctx.lineTo(px, py);
  }
  ctx.strokeStyle = `rgba(210, 245, 255, ${0.42 + intensity * 0.5})`;
  ctx.lineWidth = 1.4 + intensity * 1.8;
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();
}

/**
 * Interactive Genkidama (Spirit Bomb) overlay active only during Super Saiyan mode.
 * States: IDLE -> COLLECTING_ENERGY -> READY_TO_THROW -> ATTACK_RELEASED -> IDLE.
 */
export function GenkidamaOverlay({
  active,
  hands,
  settings,
  energyContribution,
  onGoalReached,
  onStateChange,
  onAttackVideoStateChange
}: GenkidamaOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [uiState, setUiState] = useState<GenkidamaState>("IDLE");
  const [energyCount, setEnergyCount] = useState(0);
  const [playingAttackVideo, setPlayingAttackVideo] = useState(false);

  const stateRef = useRef<GenkidamaState>("IDLE");
  const handsRef = useRef<GenkidamaHandsPose | null>(hands);
  const activeRef = useRef(active);
  const settingsRef = useRef(settings);
  const energyCountRef = useRef(0);
  const absorbedEnergyRef = useRef(0);
  const lastContributionIdRef = useRef<string | null>(null);
  const flyingOrbsRef = useRef<FlyingOrb[]>([]);
  const ripplesRef = useRef<EnergyRipple[]>([]);
  const goalAnnouncedRef = useRef(false);
  const onGoalReachedRef = useRef(onGoalReached);
  const onStateChangeRef = useRef(onStateChange);
  const onAttackVideoStateChangeRef = useRef(onAttackVideoStateChange);
  const avatarCacheRef = useRef<Map<string, HTMLImageElement | "failed">>(new Map());
  const chargeAudioCtxRef = useRef<AudioContext | null>(null);
  const chargeBufferRef = useRef<AudioBuffer | null>(null);
  const chargeBufferLoadingRef = useRef<Promise<AudioBuffer | null> | null>(null);
  const chargeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const chargeGainRef = useRef<GainNode | null>(null);
  const chargePlayingRef = useRef(false);
  const readyAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopChargeAudio = () => {
    chargePlayingRef.current = false;
    if (chargeSourceRef.current) {
      try { chargeSourceRef.current.stop(); } catch { /* already stopped */ }
      try { chargeSourceRef.current.disconnect(); } catch { /* ignore */ }
      chargeSourceRef.current = null;
    }
    if (chargeGainRef.current) {
      try { chargeGainRef.current.disconnect(); } catch { /* ignore */ }
      chargeGainRef.current = null;
    }
  };

  const startChargeAudio = () => {
    if (chargePlayingRef.current) return;
    chargePlayingRef.current = true;
    void (async () => {
      const AudioCtx = window.AudioContext;
      if (!AudioCtx) return;
      if (!chargeAudioCtxRef.current || chargeAudioCtxRef.current.state === "closed") {
        chargeAudioCtxRef.current = new AudioCtx();
      }
      const audioCtx = chargeAudioCtxRef.current;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => undefined);
      }
      if (!chargeBufferRef.current) {
        if (!chargeBufferLoadingRef.current) {
          chargeBufferLoadingRef.current = fetch(GENKIDAMA_CHARGE_LOOP_URL)
            .then(res => res.arrayBuffer())
            .then(data => audioCtx.decodeAudioData(data))
            .then(decoded => {
              chargeBufferRef.current = decoded;
              return decoded;
            })
            .catch(() => {
              chargeBufferLoadingRef.current = null;
              return null;
            });
        }
        await chargeBufferLoadingRef.current;
      }
      const buffer = chargeBufferRef.current;
      if (!buffer || !chargePlayingRef.current || audioCtx.state !== "running") return;

      const channel = buffer.getChannelData(0);
      let first = 0;
      let last = channel.length - 1;
      while (first < last && Math.abs(channel[first]) < 0.004) first += 1;
      while (last > first && Math.abs(channel[last]) < 0.004) last -= 1;
      const loopStart = Math.min(buffer.duration * 0.25, first / buffer.sampleRate + 0.02);
      const loopEnd = Math.min(buffer.duration, Math.max(loopStart + 0.5, last / buffer.sampleRate - 0.02));

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = loopEnd;
      const gain = audioCtx.createGain();
      const targetVol = Math.max(0, Math.min(1, settingsRef.current.genkidamaVolume ?? GENKIDAMA_CHARGE_GAIN));
      gain.gain.setValueAtTime(targetVol, audioCtx.currentTime);
      source.connect(gain);
      gain.connect(audioCtx.destination);
      source.start(0, loopStart);
      chargeSourceRef.current = source;
      chargeGainRef.current = gain;
    })();
  };

  handsRef.current = hands;
  activeRef.current = active;
  settingsRef.current = settings;
  onGoalReachedRef.current = onGoalReached;
  onStateChangeRef.current = onStateChange;
  onAttackVideoStateChangeRef.current = onAttackVideoStateChange;

  useEffect(() => {
    onStateChangeRef.current?.(uiState);
  }, [uiState]);

  useEffect(() => {
    onAttackVideoStateChangeRef.current?.(playingAttackVideo);
  }, [playingAttackVideo]);

  useEffect(() => {
    const gain = chargeGainRef.current;
    const ctx = chargeAudioCtxRef.current;
    if (gain && ctx && ctx.state === "running") {
      const targetVol = Math.max(0, Math.min(1, settings.genkidamaVolume ?? GENKIDAMA_CHARGE_GAIN));
      gain.gain.setValueAtTime(targetVol, ctx.currentTime);
    }
  }, [settings.genkidamaVolume]);

  useEffect(() => {
    return () => {
      onAttackVideoStateChangeRef.current?.(false);
    };
  }, []);

  const required = Math.max(1, settings.requiredComments);

  const resetRound = () => {
    stopChargeAudio();
    stateRef.current = "IDLE";
    energyCountRef.current = 0;
    absorbedEnergyRef.current = 0;
    flyingOrbsRef.current = [];
    ripplesRef.current = [];
    goalAnnouncedRef.current = false;
    setUiState("IDLE");
    setEnergyCount(0);
    setPlayingAttackVideo(false);
  };

  // Accept incoming comment/gift energy contributions only in COLLECTING_ENERGY state.
  useEffect(() => {
    if (!active || !energyContribution) return;
    if (energyContribution.id === lastContributionIdRef.current) return;
    lastContributionIdRef.current = energyContribution.id;

    if (stateRef.current !== "COLLECTING_ENERGY") return;

    const nextCount = Math.min(required, energyCountRef.current + Math.max(1, energyContribution.amount));
    energyCountRef.current = nextCount;
    setEnergyCount(nextCount);

    // Spawn flying energy orb from viewer/comment direction, batched if too many are in flight.
    if (energyContribution.avatarUrl && !avatarCacheRef.current.has(energyContribution.avatarUrl)) {
      const url = energyContribution.avatarUrl;
      const img = new Image();
      if (!url.startsWith("data:")) img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => { avatarCacheRef.current.set(url, img); };
      img.onerror = () => { avatarCacheRef.current.set(url, "failed"); };
      img.src = url;
    }
    if (flyingOrbsRef.current.length < MAX_FLYING_ORBS) {
      const startX = energyContribution.originX ?? (Math.random() < 0.5 ? 0.08 + Math.random() * 0.14 : 0.78 + Math.random() * 0.14);
      const startY = energyContribution.originY ?? (0.28 + Math.random() * 0.56);
      flyingOrbsRef.current.push({
        startX,
        startY,
        ctrlX: clamp(startX + (0.5 - startX) * 0.45 + (Math.random() - 0.5) * 0.25, 0.05, 0.95),
        ctrlY: clamp(Math.min(startY, 0.22) - 0.12, 0.02, 0.85),
        progress: 0,
        speed: 0.022 + Math.random() * 0.01,
        size: 13 + Math.random() * 3,
        avatarUrl: energyContribution.avatarUrl,
        initial: (energyContribution.username?.trim().slice(0, 1) || "★").toUpperCase()
      });
    } else {
      // Batch into absorbed energy directly when queue is full.
      absorbedEnergyRef.current = Math.min(required, absorbedEnergyRef.current + 1);
    }

    if (nextCount >= required) {
      stateRef.current = "READY_TO_THROW";
      setUiState("READY_TO_THROW");
      if (!goalAnnouncedRef.current) {
        goalAnnouncedRef.current = true;
        try {
          if (!readyAudioRef.current) {
            readyAudioRef.current = new Audio(GENKIDAMA_READY_URL);
            readyAudioRef.current.volume = 0.9;
          }
          readyAudioRef.current.currentTime = 0;
          void readyAudioRef.current.play().catch(() => undefined);
        } catch { /* ignore */ }
        onGoalReachedRef.current();
      }
    }
  }, [active, energyContribution, required]);

  // Reset everything cleanly if Super Saiyan is turned off.
  useEffect(() => {
    if (!active) {
      resetRound();
    }
  }, [active]);

  // Main real-time animation loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!active || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastDrawAt = 0;
    let needsClear = false;
    let raisedFrames = 0;
    let lastRaisedAt = 0;
    let lastReadyHandsY = 0.2;
    let readyDepthScale = 1;
    let fadeAlpha = 1;
    let smoothX = 0.5;
    let smoothY = 0.2;
    let displayRadius = 26;
    let surgeStartedAt = 0;
    let noVideoResetTimer: number | null = null;

    const particles: SwirlParticle[] = Array.from({ length: 40 }, (_, index) => ({
      angle: (index / 40) * Math.PI * 2,
      orbitFactor: 0.72 + (index % 8) * 0.12,
      speed: 0.022 + (index % 5) * 0.01,
      size: 1.8 + (index % 4) * 0.9,
      white: index % 3 === 0
    }));

    const render = (now: number) => {
      if (!activeRef.current) return;
      if (now - lastDrawAt < 30) {
        rafId = window.requestAnimationFrame(render);
        return;
      }
      lastDrawAt = now;

      const currentHands = handsRef.current;
      const currentState = stateRef.current;

      if (currentState === "IDLE" && !currentHands?.raisedAboveHead) {
        if (needsClear) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          needsClear = false;
        }
        raisedFrames = 0;
        rafId = window.requestAnimationFrame(render);
        return;
      }
      needsClear = true;

      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.clearRect(0, 0, width, height);

      // Activation: detect both arms raised above head
      if (currentState === "IDLE") {
        if (currentHands?.raisedAboveHead) {
          raisedFrames += 1;
          if (raisedFrames >= 3) {
            stateRef.current = "COLLECTING_ENERGY";
            energyCountRef.current = 0;
            absorbedEnergyRef.current = 0;
            goalAnnouncedRef.current = false;
            lastRaisedAt = now;
            readyDepthScale = 1;
            fadeAlpha = 1;
            displayRadius = 28;
            setEnergyCount(0);
            setUiState("COLLECTING_ENERGY");
            startChargeAudio();
          }
        } else {
          raisedFrames = 0;
        }
      } else if (currentState === "COLLECTING_ENERGY") {
        if (currentHands?.raisedAboveHead) {
          lastRaisedAt = now;
          fadeAlpha = Math.min(1, fadeAlpha + 0.12);
          startChargeAudio();
        } else {
          // Stop the Genkidama loop sound immediately when arms drop
          stopChargeAudio();
          if (now - lastRaisedAt > 260) {
            fadeAlpha = Math.max(0, fadeAlpha - 0.045);
            if (fadeAlpha <= 0.02) {
              raisedFrames = 0;
              fadeAlpha = 1;
              resetRound();
            }
          }
        }
      } else if (currentState === "READY_TO_THROW") {
        fadeAlpha = 1;
        if (!currentHands?.raisedAboveHead) {
          stopChargeAudio();
        }
        if (currentHands) {
          const depthFactor = clamp((currentHands.handScale - 0.11) / 0.12, 0, 1);
          readyDepthScale = readyDepthScale * 0.78 + (1 + depthFactor * 1.15) * 0.22;
          const movedDownFast = currentHands.y - lastReadyHandsY > 0.12 && currentHands.y >= 0.38;
          lastReadyHandsY = currentHands.y;
          if (!currentHands.raisedAboveHead) {
            smoothX = smoothX * 0.72 + clamp(currentHands.x, 0.18, 0.82) * 0.28;
            smoothY = smoothY * 0.72 + clamp(currentHands.y, 0.12, 0.65) * 0.28;
          }
          if (currentHands.throwingForward || movedDownFast) {
            stopChargeAudio();
            stateRef.current = "ATTACK_RELEASED";
            surgeStartedAt = now;
            setUiState("ATTACK_RELEASED");
          }
        }
      } else if (currentState === "ATTACK_RELEASED") {
        smoothX = smoothX * 0.85 + 0.5 * 0.15;
        smoothY = smoothY * 0.85 + 0.52 * 0.15;
      }

      if (currentHands && (currentState === "COLLECTING_ENERGY" || currentState === "READY_TO_THROW")) {
        if (currentHands.raisedAboveHead) {
          const targetX = clamp(currentHands.x, 0.22, 0.78);
          const targetY = clamp(currentHands.y - 0.11, 0.08, 0.22);
          smoothX = smoothX * 0.78 + targetX * 0.22;
          smoothY = smoothY * 0.78 + targetY * 0.22;
        }
      }

      if (stateRef.current === "COLLECTING_ENERGY" || stateRef.current === "READY_TO_THROW" || stateRef.current === "ATTACK_RELEASED") {
        const isReady = stateRef.current === "READY_TO_THROW";
        const isReleased = stateRef.current === "ATTACK_RELEASED";

        if (isReleased) {
          const surgeT = clamp((now - surgeStartedAt) / FORWARD_SURGE_MS, 0, 1);
          if (surgeT >= 1 && !playingAttackVideo) {
            setPlayingAttackVideo(true);
          }
        }

        if (!playingAttackVideo) {
          const cx = smoothX * width;
          const cy = smoothY * height;
          const req = Math.max(1, settingsRef.current.requiredComments);

          // Advance flying orbs & absorb into sphere
          const remainingOrbs: FlyingOrb[] = [];
          for (const orb of flyingOrbsRef.current) {
            orb.progress += orb.speed;
            if (orb.progress >= 1) {
              absorbedEnergyRef.current = Math.min(req, absorbedEnergyRef.current + 1);
              ripplesRef.current.push({
                radius: displayRadius * 0.85,
                maxRadius: displayRadius * 2.1,
                alpha: 0.78
              });
              continue;
            }
            const t = orb.progress;
            const inv = 1 - t;
            const ox = inv * inv * (orb.startX * width) + 2 * inv * t * (orb.ctrlX * width) + t * t * cx;
            const oy = inv * inv * (orb.startY * height) + 2 * inv * t * (orb.ctrlY * height) + t * t * cy;
            remainingOrbs.push(orb);

            // Outer energy glow surrounding the viewer's profile picture
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            const orbGlow = ctx.createRadialGradient(ox, oy, orb.size * 0.6, ox, oy, orb.size * 2.3);
            orbGlow.addColorStop(0, "rgba(255, 255, 255, 0.92)");
            orbGlow.addColorStop(0.42, "rgba(56, 189, 248, 0.85)");
            orbGlow.addColorStop(1, "rgba(37, 99, 235, 0)");
            ctx.fillStyle = orbGlow;
            ctx.beginPath();
            ctx.arc(ox, oy, orb.size * 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Circular profile picture inside the energy orb
            ctx.save();
            ctx.beginPath();
            ctx.arc(ox, oy, orb.size, 0, Math.PI * 2);
            ctx.clip();
            const cached = orb.avatarUrl ? avatarCacheRef.current.get(orb.avatarUrl) : undefined;
            if (cached && cached !== "failed" && cached.complete && cached.naturalWidth > 0) {
              ctx.drawImage(cached, ox - orb.size, oy - orb.size, orb.size * 2, orb.size * 2);
            } else {
              ctx.fillStyle = "#1d4ed8";
              ctx.fillRect(ox - orb.size, oy - orb.size, orb.size * 2, orb.size * 2);
              ctx.fillStyle = "#ffffff";
              ctx.font = `700 ${Math.round(orb.size * 0.95)}px sans-serif`;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(orb.initial, ox, oy + 1);
            }
            ctx.restore();

            // Crisp cyan-white energy ring framing the avatar
            ctx.save();
            ctx.strokeStyle = "rgba(224, 242, 254, 0.92)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(ox, oy, orb.size, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          flyingOrbsRef.current = remainingOrbs;

          const effectiveEnergy = isReady || isReleased
            ? req
            : Math.max(absorbedEnergyRef.current, energyCountRef.current * 0.7);
          const progressRatio = clamp(effectiveEnergy / req, 0, 1);

          // Smoothly grow sphere without flickering or sudden jumps
          const minR = width * 0.055;
          const maxR = width * 0.175;
          const surgeT = isReleased ? clamp((now - surgeStartedAt) / FORWARD_SURGE_MS, 0, 1) : 0;
          const surgeScale = isReleased
            ? readyDepthScale * (1 + Math.pow(surgeT, 1.35) * 3.8)
            : isReady
              ? readyDepthScale
              : 1;
          const alphaScale = stateRef.current === "COLLECTING_ENERGY" ? 0.55 + 0.45 * fadeAlpha : 1;
          const drawAlpha = stateRef.current === "COLLECTING_ENERGY" ? fadeAlpha : 1;
          const targetRadius = (minR + (maxR - minR) * Math.pow(progressRatio, 0.78)) * surgeScale * alphaScale;
          displayRadius = displayRadius * (isReleased ? 0.78 : 0.9) + targetRadius * (isReleased ? 0.22 : 0.1);

          // Subtle ambient blue illumination when sphere grows large
          if (progressRatio > 0.2 || isReady || isReleased) {
            const bgAlpha = (isReady || isReleased ? 0.36 : progressRatio * 0.25) * drawAlpha;
            const wash = ctx.createRadialGradient(cx, cy, displayRadius * 0.5, cx, cy, height * 0.85);
            wash.addColorStop(0, `rgba(56, 189, 248, ${bgAlpha})`);
            wash.addColorStop(0.6, `rgba(3, 24, 72, ${bgAlpha * 0.65})`);
            wash.addColorStop(1, "rgba(1, 8, 28, 0)");
            ctx.fillStyle = wash;
            ctx.fillRect(0, 0, width, height);
          }

          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = drawAlpha;

          // Absorption ripples
          const nextRipples: EnergyRipple[] = [];
          for (const ripple of ripplesRef.current) {
            ripple.radius += 3.2;
            ripple.alpha *= 0.91;
            if (ripple.alpha > 0.03 && ripple.radius < ripple.maxRadius) {
              nextRipples.push(ripple);
              ctx.strokeStyle = `rgba(186, 230, 253, ${ripple.alpha})`;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.arc(cx, cy, ripple.radius, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          ripplesRef.current = nextRipples;

          // Giant blue-white Genkidama sphere
          const pulse = Math.sin(now * 0.015) * (2 + progressRatio * 5);
          const r = displayRadius + pulse;
          const sphere = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.55);
          sphere.addColorStop(0, "rgba(255, 255, 255, 0.98)");
          sphere.addColorStop(0.32, `rgba(224, 242, 254, ${0.84 + progressRatio * 0.14})`);
          sphere.addColorStop(0.62, `rgba(56, 189, 248, ${0.62 + progressRatio * 0.3})`);
          sphere.addColorStop(0.86, `rgba(37, 99, 235, ${0.28 + progressRatio * 0.25})`);
          sphere.addColorStop(1, "rgba(29, 78, 216, 0)");
          ctx.fillStyle = sphere;
          ctx.beginPath();
          ctx.arc(cx, cy, r * 1.55, 0, Math.PI * 2);
          ctx.fill();

          // Swirling blue/white particles around the sphere
          for (const p of particles) {
            p.angle += p.speed * (1 + progressRatio * 1.6);
            const orbit = r * p.orbitFactor;
            const px = cx + Math.cos(p.angle) * orbit;
            const py = cy + Math.sin(p.angle) * orbit * 0.88;
            ctx.fillStyle = p.white
              ? `rgba(255, 255, 255, ${0.55 + progressRatio * 0.4})`
              : `rgba(125, 211, 252, ${0.5 + progressRatio * 0.4})`;
            ctx.beginPath();
            ctx.arc(px, py, p.size * (0.8 + progressRatio * 0.5), 0, Math.PI * 2);
            ctx.fill();
          }

          // Electrical sparks & discharges
          const arcCount = isReady ? 6 : Math.max(2, Math.round(2 + progressRatio * 3));
          for (let i = 0; i < arcCount; i += 1) {
            drawElectricArc(ctx, cx, cy, r * 1.05, Math.random() * Math.PI * 2, isReady ? 1 : progressRatio);
          }

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      stopChargeAudio();
      if (noVideoResetTimer !== null) window.clearTimeout(noVideoResetTimer);
    };
  }, [active, playingAttackVideo]);

  if (!active) return null;

  const progressPct = Math.min(100, Math.round((energyCount / required) * 100));
  const videoSrc = settings.attackVideoPath
    ? `livefx-media://genkidama-attack?v=${encodeURIComponent(settings.attackVideoPath)}`
    : DEFAULT_ATTACK_VIDEO_URL;

  return (
    <div className="genkidama-layer" aria-label="Genkidama energy gathering overlay">
      <canvas ref={canvasRef} className="genkidama-canvas" />
      {(uiState === "COLLECTING_ENERGY" || uiState === "READY_TO_THROW") && (
        <div className={`genkidama-hud ${uiState === "READY_TO_THROW" ? "ready" : ""}`}>
          <div className="genkidama-hud-label">
            {uiState === "READY_TO_THROW"
              ? `¡LISTO PARA LANZAR! · ${energyCount} / ${required}`
              : `${settings.collectingLabel?.trim() || "Coleccionando energia"} · ${energyCount} / ${required}`}
          </div>
          <div className="genkidama-progress-track">
            <div className="genkidama-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}
      {uiState === "ATTACK_RELEASED" && playingAttackVideo && (
        <video
          ref={videoRef}
          className="genkidama-attack-video"
          src={videoSrc}
          autoPlay
          playsInline
          onEnded={() => resetRound()}
          onError={() => resetRound()}
        />
      )}
    </div>
  );
}
