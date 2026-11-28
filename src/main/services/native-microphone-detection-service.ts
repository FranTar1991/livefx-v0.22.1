import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import type { AudioInputFeatures, MicrophoneDetectionState } from "../../shared/contracts";

type HelperMessage =
  | { type: "state"; state: "starting" | "listening" | "off"; message: string }
  | ({ type: "audioFeatures" } & AudioInputFeatures)
  | { type: "error"; message: string; code?: string };

/** Owns the native macOS microphone-feature helper process and its JSON protocol. */
export class NativeMicrophoneDetectionService {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuffer = "";
  private stopping = false;
  private terminalError = false;

  constructor(
    private readonly executablePath: string,
    private readonly onState: (state: MicrophoneDetectionState) => void,
    private readonly onAudioFeatures: (features: AudioInputFeatures) => void
  ) {}

  start(): { ok: boolean; message: string } {
    if (process.platform !== "darwin") {
      const message = "Microphone pattern detection requires the native macOS audio helper.";
      this.setState("unsupported", false, message);
      return { ok: false, message };
    }
    if (!existsSync(this.executablePath)) {
      const message = "The native macOS audio-detection helper is not built. Check the Swift build output in Terminal; manual effects and camera detections remain available.";
      this.setState("unsupported", false, message);
      return { ok: false, message };
    }
    if (this.child) return { ok: true, message: "Microphone pattern detection is already starting or listening." };

    this.stopping = false;
    this.terminalError = false;
    this.stdoutBuffer = "";
    this.setState("starting", true, "Starting microphone sound-pattern detection…");
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(this.executablePath, [], { stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not launch the native macOS audio helper.";
      this.setState("error", false, message);
      return { ok: false, message };
    }

    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      if (this.child === child) this.consumeStdout(String(chunk));
    });
    child.stderr.on("data", chunk => {
      if (this.child !== child) return;
      const diagnostic = String(chunk).trim();
      if (diagnostic) console.warn(`[LiveFX audio helper] ${diagnostic.slice(0, 500)}`);
    });
    child.on("error", error => {
      if (this.child !== child) return;
      this.child = null;
      if (!this.stopping) this.setState("error", false, `Could not start macOS microphone detection: ${error.message}`);
    });
    child.on("close", code => {
      if (this.child !== child) return;
      this.child = null;
      if (!this.stopping && !this.terminalError && code !== 0) {
        this.setState("error", false, "macOS microphone detection stopped unexpectedly. Check microphone permission in System Settings → Privacy & Security → Microphone.");
      } else if (!this.stopping && !this.terminalError && code === 0) {
        this.setState("off", false, "Microphone detection stopped.");
      }
    });
    return { ok: true, message: "The native microphone helper started. Waiting for macOS microphone permission…" };
  }

  stop(): void {
    this.stopping = true;
    const child = this.child;
    this.child = null;
    this.stdoutBuffer = "";
    if (child) this.terminateChild(child);
    this.setState("off", false, "Voice detection is off. The microphone is not being used.");
  }

  dispose(): void { this.stop(); }

  private consumeStdout(chunk: string): void {
    this.stdoutBuffer += chunk;
    if (this.stdoutBuffer.length > 32_768) {
      this.stdoutBuffer = "";
      this.terminalError = true;
      this.setState("error", false, "The native audio helper returned an oversized message and was stopped.");
      this.stopChildOnly();
      return;
    }
    let newline = this.stdoutBuffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.stdoutBuffer.slice(0, newline).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(newline + 1);
      if (line) this.handleMessage(line);
      newline = this.stdoutBuffer.indexOf("\n");
    }
  }

  private handleMessage(line: string): void {
    let message: HelperMessage;
    try { message = JSON.parse(line) as HelperMessage; }
    catch {
      console.warn("[LiveFX] Ignored invalid native audio-helper message.");
      return;
    }
    if (message.type === "audioFeatures") {
      if (Number.isFinite(message.at) && Number.isFinite(message.rms) && Number.isFinite(message.peak) &&
          Number.isFinite(message.zeroCrossingRate) && message.rms >= 0 && message.rms <= 1 &&
          message.peak >= 0 && message.peak <= 1 && message.zeroCrossingRate >= 0 && message.zeroCrossingRate <= 1) {
        this.onAudioFeatures({ at: message.at, rms: message.rms, peak: message.peak, zeroCrossingRate: message.zeroCrossingRate });
      }
      return;
    }
    if (message.type === "error") {
      if (typeof message.message !== "string") return;
      this.terminalError = true;
      this.setState("error", false, message.message.slice(0, 300));
      this.stopChildOnly();
      return;
    }
    if (message.type === "state") {
      if (this.terminalError || typeof message.message !== "string") return;
      if (message.state !== "starting" && message.state !== "listening" && message.state !== "off") return;
      this.setState(message.state, message.state === "starting" || message.state === "listening", message.message.slice(0, 300));
    }
  }

  private stopChildOnly(): void {
    this.stopping = true;
    const child = this.child;
    this.child = null;
    if (child) this.terminateChild(child);
  }

  private terminateChild(child: ChildProcessWithoutNullStreams): void {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill("SIGTERM");
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }, 1200);
  }

  private setState(kind: MicrophoneDetectionState["kind"], active: boolean, message: string): void {
    this.onState({ kind, active, message });
  }
}
