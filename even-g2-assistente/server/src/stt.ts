import { config } from "./config.js";

/**
 * Transcreve um arquivo WAV usando um endpoint compatível com
 * `POST /audio/transcriptions` (OpenAI, Groq, servidores Whisper locais...).
 */
export async function transcribe(wav: Buffer): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "fala.wav");
  form.append("model", config.stt.model);
  form.append("language", config.stt.language);
  form.append("response_format", "json");

  const res = await fetch(`${config.stt.baseUrl}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.stt.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Falha na transcrição (HTTP ${res.status}): ${detail}`);
  }

  const data = (await res.json()) as { text?: unknown };
  return typeof data.text === "string" ? data.text.trim() : "";
}
