# LUZIA nos óculos Even G2

Assistente de IA por voz para os óculos **Even Realities G2**. Você toca na haste,
faz a pergunta em voz alta e a resposta da LUZIA (gerada pelo Claude) aparece nas lentes.

```
 Óculos G2  ──Bluetooth──  App Even (celular)  ──HTTPS──  Servidor LUZIA  ──►  Transcrição (Whisper)
 (tela + microfones)        roda o app/ (WebView)          server/            ──►  Claude (Anthropic)
```

- **`app/`**: plugin Even Hub (Vite + TypeScript + `@evenrealities/even_hub_sdk`). Desenha nas
  lentes, captura o áudio dos 4 microfones do G2 e mostra a resposta em tempo real.
- **`server/`**: servidor Node que guarda as chaves de API. Recebe o áudio, transcreve,
  pergunta ao Claude e devolve a resposta em streaming. As chaves **nunca** vão para o app:
  o pacote `.ehpk` pode ser extraído por qualquer pessoa.

## Como usar nos óculos

| Gesto (haste ou anel R1)  | Ação                                         |
| ------------------------- | -------------------------------------------- |
| Toque                     | Começa a ouvir                               |
| Toque de novo             | Envia a pergunta                             |
| Segurar                   | Ouve enquanto você segura e envia ao soltar  |
| Dois toques               | Nova conversa (ou cancela a gravação)        |
| Deslizar                  | Rola respostas longas                        |

A LUZIA lembra as últimas 10 perguntas da conversa. Ela pesquisa na web quando a
pergunta depende de informação atual. Cada gravação dura no máximo 60 s.
No celular, a tela do app mostra a mesma conversa e tem um campo para digitar perguntas.

## 1. Servidor

Requisitos: Node 22.9+, uma chave da API do Claude e uma chave de um serviço de transcrição
compatível com `/audio/transcriptions` (OpenAI Whisper, Groq ou um Whisper local).

```bash
cd server
cp .env.example .env      # preencha ANTHROPIC_API_KEY, STT_API_KEY e APP_TOKEN
npm install
npm run dev               # http://localhost:8787  (GET /health para testar)
```

O app precisa acessar o servidor por **HTTPS público**:

- **Produção:** publique a pasta `server/` (tem `Dockerfile`) em Render, Railway, Fly.io,
  num VPS etc., e configure as mesmas variáveis do `.env` no painel da hospedagem.
- **Testes rápidos:** exponha o servidor local com um túnel, por exemplo
  `cloudflared tunnel --url http://localhost:8787`.

| Variável           | Padrão                      | Para que serve                                                  |
| ------------------ | --------------------------- | --------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`| —                           | Chave do Claude                                                 |
| `ASSISTANT_MODEL`  | `claude-opus-5-5`           | Modelo do Claude                                                |
| `ASSISTANT_EFFORT` | `low`                       | Profundidade de raciocínio (`low` responde mais rápido)          |
| `WEB_SEARCH`       | `true`                      | Pesquisa na web para fatos atuais                               |
| `STT_BASE_URL`     | `https://api.openai.com/v1` | Endpoint de transcrição (Groq: `https://api.groq.com/openai/v1`) |
| `STT_API_KEY`      | —                           | Chave do serviço de transcrição                                 |
| `STT_MODEL`        | `whisper-1`                 | Modelo de transcrição (Groq: `whisper-large-v3`)                |
| `APP_TOKEN`        | —                           | Senha compartilhada com o app (`openssl rand -hex 32`)           |
| `SYSTEM_PROMPT`    | prompt da LUZIA             | Personalidade/instruções da assistente                          |

Se o Claude recusar um pedido por política de segurança, o servidor tenta automaticamente
outro modelo (`fallbacks: "default"`).

## 2. App dos óculos

```bash
cd app
cp .env.example .env      # VITE_SERVER_URL=https://seu-servidor  e  VITE_APP_TOKEN=<mesmo APP_TOKEN>
npm install
npm run dev               # servidor de desenvolvimento na porta 5173
```

**Testar no simulador (sem óculos):** em outro terminal, `npm run simulator`.

**Testar nos seus óculos:** celular e computador na mesma rede Wi-Fi, depois

```bash
npm run qr -- http://IP-DO-COMPUTADOR:5173
```

Escaneie o QR code com o app Even Realities. O app abre no celular e aparece nas lentes.

**Gerar o pacote para instalar/publicar:**

```bash
npx evenhub login
npm run pack              # gera luzia-g2.ehpk (a whitelist de rede vem do VITE_SERVER_URL)
npx evenhub create luzia-g2.ehpk   # primeira vez; depois: npx evenhub upload luzia-g2.ehpk
```

Antes de publicar, troque o `package_id` em `app/app.json` (`com.luzia.assistente`) por um seu.

### Acentos

No simulador, os acentos aparecem normalmente. Se nos óculos reais faltarem letras como
`ã`, `ç` ou `é`, defina `VITE_STRIP_ACCENTS=true` no `app/.env`. O texto passa a sair sem acentos.

## Segurança e privacidade

- O `APP_TOKEN` fica dentro do pacote do app. Ele impede o uso casual do servidor, mas
  quem extrair o `.ehpk` consegue lê-lo. Defina um **limite de gastos** no console da
  Anthropic e no serviço de transcrição, e troque o token se ele vazar.
- O servidor não grava áudio nem conversas, mas a voz vai para o serviço de transcrição
  e o texto vai para a Anthropic. A política de privacidade atual da LUZIA diz que os dados
  não são compartilhados com terceiros. **Atualize a política antes de distribuir o app.**

## Como foi testado

- `server/`: testado de ponta a ponta com serviços simulados no lugar do Claude e do
  Whisper. Foram cobertos áudio WAV e texto, streaming, histórico, token inválido
  (401) e pedido inválido.
- `app/`: testado no **simulador oficial Even Hub 0.9.5** com um microfone virtual.
  Funcionaram o desenho das lentes, toque para falar, segurar para falar, envio do
  áudio, resposta em streaming, histórico, "dois toques" e o aviso de áudio curto.
- **Ainda não foi testado** com o Claude e o Whisper de verdade, nem nos óculos físicos.
