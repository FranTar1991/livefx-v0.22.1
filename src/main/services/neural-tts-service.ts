import type { SpeechVoiceInfo } from "../../shared/contracts";

export const NEURAL_TTS_VOICES: SpeechVoiceInfo[] = [
  { voiceURI: "neural:es-MX-DaliaNeural", name: "Dalia (Natural)", lang: "es-MX", isDefault: true },
  { voiceURI: "neural:es-MX-JorgeNeural", name: "Jorge (Natural)", lang: "es-MX", isDefault: false },
  { voiceURI: "neural:es-US-PalomaNeural", name: "Paloma (Natural)", lang: "es-US", isDefault: false },
  { voiceURI: "neural:es-US-AlonsoNeural", name: "Alonso (Natural)", lang: "es-US", isDefault: false },
  { voiceURI: "neural:es-CO-SalomeNeural", name: "Salomé (Natural)", lang: "es-CO", isDefault: false },
  { voiceURI: "neural:es-ES-ElviraNeural", name: "Elvira (Natural)", lang: "es-ES", isDefault: false },
  { voiceURI: "neural:en-US-AriaNeural", name: "Aria (Natural)", lang: "en-US", isDefault: false },
  { voiceURI: "neural:en-US-GuyNeural", name: "Guy (Natural)", lang: "en-US", isDefault: false }
];

const DEFAULT_NEURAL_VOICE = "es-MX-DaliaNeural";
const ALLOWED_NEURAL_VOICES = new Set(
  NEURAL_TTS_VOICES.map(v => v.voiceURI.replace(/^neural:/, ""))
);

/**
 * Synthesizes natural neural speech in the Electron main process using msedge-tts.
 * Returns base64 MP3 audio so the Output renderer can play it directly and fall
 * back to system Web Speech if offline.
 */
export class NeuralTtsService {
  async synthesize(
    rawText: string,
    voiceURI: string | null,
    rate: number
  ): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }> {
    const text = typeof rawText === "string" ? rawText.trim().slice(0, 300) : "";
    if (!text) return { ok: false, error: "Empty speech text." };

    const requestedVoice = typeof voiceURI === "string" && voiceURI.startsWith("neural:")
      ? voiceURI.slice("neural:".length)
      : DEFAULT_NEURAL_VOICE;
    const voice = ALLOWED_NEURAL_VOICES.has(requestedVoice) ? requestedVoice : DEFAULT_NEURAL_VOICE;

    const clampedRate = typeof rate === "number" && Number.isFinite(rate)
      ? Math.max(0.75, Math.min(1.35, rate))
      : 1;
    const pct = Math.round((clampedRate - 1) * 100);
    const rateString = `${pct >= 0 ? "+" : ""}${pct}%`;

    try {
      const mod = await import("msedge-tts");
      const { MsEdgeTTS, OUTPUT_FORMAT } = mod;
      const tts = new MsEdgeTTS();
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

      const { audioStream } = tts.toStream(text, { rate: rateString });
      const buffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        const timeout = setTimeout(() => {
          reject(new Error("Neural TTS timed out."));
        }, 6500);

        audioStream.on("data", (chunk: Buffer | Uint8Array) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        audioStream.on("end", () => {
          clearTimeout(timeout);
          resolve(Buffer.concat(chunks));
        });
        audioStream.on("error", (err: unknown) => {
          clearTimeout(timeout);
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      });

      if (buffer.length === 0) {
        return { ok: false, error: "Neural TTS returned empty audio." };
      }
      return {
        ok: true,
        audioBase64: buffer.toString("base64"),
        mimeType: "audio/mpeg"
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: message };
    }
  }
}
