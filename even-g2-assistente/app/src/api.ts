export type ChatTurn = { role: "user" | "assistant"; content: string };

export type AskEvent =
  | { type: "transcript"; text: string }
  | { type: "delta"; text: string }
  | { type: "done"; text: string }
  | { type: "error"; message: string };

const SERVER_URL = (import.meta.env.VITE_SERVER_URL ?? "").replace(/\/+$/, "");
const APP_TOKEN = import.meta.env.VITE_APP_TOKEN ?? "";

export function isConfigured(): boolean {
  return SERVER_URL.startsWith("http") && APP_TOKEN.length > 0;
}

/**
 * Envia a pergunta (áudio WAV em base64 ou texto) e chama `onEvent` para cada
 * evento do fluxo NDJSON devolvido pelo servidor.
 */
export async function ask(
  payload: { audioWavBase64: string } | { text: string },
  history: ChatTurn[],
  onEvent: (event: AskEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${SERVER_URL}/api/ask`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${APP_TOKEN}`,
    },
    body: JSON.stringify({ ...payload, history }),
    signal,
  });

  if (!res.ok || !res.body) {
    let message = `Servidor respondeu ${res.status}.`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // corpo não era JSON
    }
    onEvent({ type: "error", message });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) onEvent(JSON.parse(line) as AskEvent);
    }
  }
  const rest = buffer.trim();
  if (rest) onEvent(JSON.parse(rest) as AskEvent);
}
