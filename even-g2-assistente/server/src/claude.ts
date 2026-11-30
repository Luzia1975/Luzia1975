import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";

const client = new Anthropic(); // lê ANTHROPIC_API_KEY do ambiente

export type ChatTurn = { role: "user" | "assistant"; content: string };

const MAX_CONTINUATIONS = 3;

function nowInSaoPaulo(): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

/**
 * Envia a conversa ao Claude e repassa o texto da resposta em pedaços
 * (`onDelta`) à medida que é gerado. Retorna o texto completo.
 */
export async function askClaude(
  history: ChatTurn[],
  question: string,
  onDelta: (text: string) => void,
): Promise<string> {
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((turn) => ({
    role: turn.role,
    content: turn.content,
  }));
  messages.push({
    role: "user",
    content: [
      // A data fica no turno do usuário (e não no system) para não invalidar o cache do prompt.
      { type: "text", text: `[Contexto: agora é ${nowInSaoPaulo()}, horário de Brasília.]` },
      { type: "text", text: question },
    ],
  });

  const tools: Anthropic.Beta.BetaToolUnion[] = config.claude.webSearch
    ? [
        {
          type: "web_search_20260209",
          name: "web_search",
          max_uses: 3,
          user_location: { type: "approximate", country: "BR", timezone: "America/Sao_Paulo" },
        },
      ]
    : [];

  let fullText = "";

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const stream = client.beta.messages.stream({
      model: config.claude.model,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      // Se o modelo principal recusar por política, a API tenta automaticamente outro modelo.
      fallbacks: "default",
      output_config: { effort: config.claude.effort },
      system: [
        { type: "text", text: config.claude.systemPrompt, cache_control: { type: "ephemeral" } },
      ],
      ...(tools.length > 0 ? { tools } : {}),
      messages,
    });

    stream.on("text", (delta) => {
      fullText += delta;
      onDelta(delta);
    });

    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      const notice = "Desculpe, não posso ajudar com esse pedido.";
      onDelta((fullText ? "\n" : "") + notice);
      return (fullText ? fullText + "\n" : "") + notice;
    }

    if (message.stop_reason === "pause_turn") {
      // A pesquisa na web pausou o turno: reenviamos para o servidor continuar de onde parou.
      messages.push({ role: "assistant", content: message.content });
      continue;
    }

    break;
  }

  return fullText.trim();
}
