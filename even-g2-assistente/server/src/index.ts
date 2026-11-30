import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import { transcribe } from "./stt.js";
import { askClaude, type ChatTurn } from "./claude.js";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function setCors(res: ServerResponse): void {
  // O app roda num WebView do app Even; a proteção real é o token Bearer.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function isAuthorized(req: IncomingMessage): boolean {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(token);
  const b = Buffer.from(config.appToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > config.limits.maxBodyBytes) {
      throw new HttpError(413, "Requisição grande demais.");
    }
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
}

function parseHistory(raw: unknown): ChatTurn[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new HttpError(400, "`history` deve ser uma lista.");

  const turns = raw.slice(-config.limits.maxHistoryMessages).map((item): ChatTurn => {
    const role = (item as { role?: unknown })?.role;
    const content = (item as { content?: unknown })?.content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") {
      throw new HttpError(400, "Item de `history` inválido.");
    }
    return { role, content: content.slice(0, config.limits.maxMessageChars) };
  });

  // A conversa precisa começar por uma mensagem do usuário.
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  return turns;
}

async function handleAsk(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = (await readJson(req)) as {
    audioWavBase64?: unknown;
    text?: unknown;
    history?: unknown;
  };
  const history = parseHistory(body.history);

  // A partir daqui a resposta é um fluxo NDJSON: uma linha JSON por evento.
  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });
  const send = (event: Record<string, unknown>) => res.write(JSON.stringify(event) + "\n");

  try {
    let question: string;
    if (typeof body.audioWavBase64 === "string" && body.audioWavBase64.length > 0) {
      question = await transcribe(Buffer.from(body.audioWavBase64, "base64"));
    } else if (typeof body.text === "string") {
      question = body.text.trim().slice(0, config.limits.maxMessageChars);
    } else {
      throw new HttpError(400, "Envie `audioWavBase64` ou `text`.");
    }

    if (!question) {
      send({ type: "error", message: "Não entendi o áudio. Tente de novo, falando mais perto." });
      return;
    }
    send({ type: "transcript", text: question });

    const answer = await askClaude(history, question, (delta) => send({ type: "delta", text: delta }));
    send({ type: "done", text: answer });
  } catch (err) {
    console.error(err);
    let message = "Algo deu errado. Tente novamente.";
    if (err instanceof HttpError) message = err.message;
    else if (err instanceof Anthropic.RateLimitError) message = "Muitas perguntas seguidas. Aguarde um pouco.";
    else if (err instanceof Anthropic.AuthenticationError) message = "Chave da API do Claude inválida no servidor.";
    else if (err instanceof Anthropic.APIError) message = `Erro na API do Claude (${err.status ?? "rede"}).`;
    send({ type: "error", message });
  } finally {
    res.end();
  }
}

const server = createServer(async (req, res) => {
  setCors(res);
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204).end();
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true}');
      return;
    }
    if (req.method === "POST" && req.url === "/api/ask") {
      if (!isAuthorized(req)) throw new HttpError(401, "Não autorizado.");
      await handleAsk(req, res);
      return;
    }
    throw new HttpError(404, "Rota não encontrada.");
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof HttpError ? err.message : "Erro interno.";
    if (status === 500) console.error(err);
    if (!res.headersSent) {
      res.writeHead(status, { "Content-Type": "application/json" });
    }
    res.end(JSON.stringify({ error: message }));
  }
});

server.listen(config.port, () => {
  console.log(`LUZIA G2 ouvindo em http://localhost:${config.port}`);
});
