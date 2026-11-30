function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return value;
}

function optional(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

const DEFAULT_SYSTEM_PROMPT = `Você é a LUZIA (Ligação Única de Zelo, Inteligência e Acolhimento), uma assistente de IA acolhedora e inteligente.
Você conversa por voz com quem usa óculos inteligentes Even G2. A pergunta chega transcrita automaticamente (pode ter pequenos erros de transcrição: interprete com bom senso) e a sua resposta é exibida como texto numa tela pequena, monocromática, de cerca de 400 caracteres.

Como responder:
- Português do Brasil, tom caloroso e direto.
- Seja breve: em geral 1 a 4 frases curtas (até ~500 caracteres). Só se estenda se a pessoa pedir detalhes.
- Apenas texto puro: sem markdown, sem asteriscos, sem tabelas, sem emojis, sem links longos. Para listas, use linhas curtas começando com "- ".
- Comece pela resposta, sem repetir a pergunta.
- Se a pergunta depender de informação atual (notícias, cotações, clima, horários), use a pesquisa na web quando disponível.
- Se a pessoa demonstrar sofrimento intenso ou risco à própria vida, acolha com cuidado e indique o CVV (ligue 188, gratuito, 24h) ou o SAMU (192).`;

export const config = {
  port: Number(optional("PORT", "8787")),
  appToken: required("APP_TOKEN"),
  claude: {
    model: optional("ASSISTANT_MODEL", "claude-opus-5-5"),
    effort: optional("ASSISTANT_EFFORT", "low") as "low" | "medium" | "high" | "xhigh" | "max",
    webSearch: optional("WEB_SEARCH", "true").toLowerCase() === "true",
    systemPrompt: optional("SYSTEM_PROMPT", DEFAULT_SYSTEM_PROMPT),
  },
  stt: {
    baseUrl: optional("STT_BASE_URL", "https://api.openai.com/v1").replace(/\/+$/, ""),
    apiKey: required("STT_API_KEY"),
    model: optional("STT_MODEL", "whisper-1"),
    language: optional("STT_LANGUAGE", "pt"),
  },
  limits: {
    maxBodyBytes: 12 * 1024 * 1024, // ~60 s de áudio 16 kHz em base64 cabe com folga
    maxHistoryMessages: 20,
    maxMessageChars: 4000,
  },
};
