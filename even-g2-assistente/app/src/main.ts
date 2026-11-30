import {
  AudioInputSource,
  OsEventTypeList,
  waitForEvenAppBridge,
  type EvenAppBridge,
  type EvenHubEvent,
} from "@evenrealities/even_hub_sdk";
import { ask, isConfigured, type ChatTurn } from "./api";
import { PcmRecorder, bytesToBase64 } from "./audio";
import { GlassesDisplay } from "./glasses";

type State = "idle" | "listening" | "thinking" | "answering";

const HELP =
  "Toque: começar a falar\n" +
  "Toque de novo: enviar a pergunta\n" +
  "Segurar: fala enquanto segura\n" +
  "Dois toques: nova conversa\n" +
  "Deslize: rolar o texto";

const MAX_RECORDING_SECONDS = 60;
const MIN_RECORDING_SECONDS = 0.5;
const MAX_HISTORY_TURNS = 20;

// ---------- Tela do celular (o WebView também é exibido no app Even) ----------

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const phoneStatus = $("status");
const phoneQuestion = $("question");
const phoneAnswer = $("answer");
const textForm = $<HTMLFormElement>("text-form");
const textInput = $<HTMLInputElement>("text-input");
const resetButton = $<HTMLButtonElement>("reset");

// ---------- Estado ----------

let bridge: EvenAppBridge | null = null;
let glasses: GlassesDisplay | null = null;
let state: State = "idle";
let history: ChatTurn[] = [];
let pushToTalk = false;
let recordingTimer: number | null = null;
let inFlight: AbortController | null = null;
let lastClickAt = 0;
const recorder = new PcmRecorder();

function show(status: string, body?: string, immediate = false): void {
  phoneStatus.textContent = status;
  void glasses?.setStatus(status);
  if (body !== undefined) {
    phoneAnswer.textContent = body;
    glasses?.setBody(body, immediate);
  }
}

function idleScreen(): void {
  state = "idle";
  const count = history.length / 2;
  show(count > 0 ? `LUZIA · ${count} pergunta(s) nesta conversa` : "LUZIA · pronta", HELP, true);
}

// ---------- Gravação ----------

async function startListening(viaLongPress: boolean): Promise<void> {
  if (state === "listening" || state === "thinking") return;
  if (!bridge) {
    show("Microfone disponível só nos óculos. Use o campo de texto.");
    return;
  }
  inFlight?.abort();
  recorder.reset();
  pushToTalk = viaLongPress;
  state = "listening";
  phoneQuestion.textContent = "";
  show("● Ouvindo...", viaLongPress ? "Fale enquanto segura." : "Fale agora. Toque para enviar.", true);

  let ok = await bridge.audioControl(true, AudioInputSource.Glasses);
  if (!ok) ok = await bridge.audioControl(true, AudioInputSource.Phone);
  if (!ok) {
    state = "idle";
    show("Erro", "Não consegui ligar o microfone. Verifique a permissão no app Even.", true);
    return;
  }
  recordingTimer = window.setTimeout(() => void stopListening(true), MAX_RECORDING_SECONDS * 1000);
}

async function stopListening(send: boolean): Promise<void> {
  if (state !== "listening") return;
  if (recordingTimer !== null) {
    window.clearTimeout(recordingTimer);
    recordingTimer = null;
  }
  await bridge?.audioControl(false);

  if (!send) {
    recorder.reset();
    idleScreen();
    return;
  }
  if (recorder.durationSeconds < MIN_RECORDING_SECONDS) {
    recorder.reset();
    state = "idle";
    show("Áudio muito curto", "Não ouvi nada. Toque e fale de novo.\n\n" + HELP, true);
    return;
  }
  const wav = recorder.toWav();
  recorder.reset();
  await sendQuestion({ audioWavBase64: bytesToBase64(wav) });
}

// ---------- Pergunta e resposta ----------

async function sendQuestion(payload: { audioWavBase64: string } | { text: string }): Promise<void> {
  if (!isConfigured()) {
    state = "idle";
    show("Configuração pendente", "Defina VITE_SERVER_URL e VITE_APP_TOKEN no arquivo .env e gere o app de novo.", true);
    return;
  }

  state = "thinking";
  show("◌ Pensando...", "text" in payload ? `Você: ${payload.text}` : "Transcrevendo...", true);
  if ("text" in payload) phoneQuestion.textContent = payload.text;

  const controller = new AbortController();
  inFlight = controller;
  let question = "text" in payload ? payload.text : "";
  let answer = "";
  let failed = false;

  try {
    await ask(
      payload,
      history,
      (event) => {
        if (controller.signal.aborted) return;
        switch (event.type) {
          case "transcript":
            question = event.text;
            phoneQuestion.textContent = question;
            show("◌ Pensando...", `Você: ${question}`);
            break;
          case "delta":
            answer += event.text;
            state = "answering";
            show("LUZIA", `Você: ${question}\n\n${answer}`);
            break;
          case "done":
            answer = event.text || answer;
            break;
          case "error":
            failed = true;
            show("Erro", event.message, true);
            break;
        }
      },
      controller.signal,
    );
  } catch (err) {
    if (controller.signal.aborted) return;
    failed = true;
    console.error(err);
    show("Sem conexão", "Não consegui falar com o servidor. Confira a internet do celular.", true);
  } finally {
    if (inFlight === controller) inFlight = null;
  }

  if (controller.signal.aborted) return;
  state = "idle";
  if (!failed && question && answer) {
    history.push({ role: "user", content: question }, { role: "assistant", content: answer });
    history = history.slice(-MAX_HISTORY_TURNS);
    show("LUZIA · toque para perguntar de novo", `Você: ${question}\n\n${answer}`, true);
  }
}

function newConversation(): void {
  inFlight?.abort();
  history = [];
  phoneQuestion.textContent = "";
  idleScreen();
}

// ---------- Entradas dos óculos ----------

function onClick(): void {
  const now = Date.now();
  if (now - lastClickAt < 250) return; // o mesmo toque pode chegar por dois canais
  lastClickAt = now;
  if (state === "listening") void stopListening(true);
  else if (state === "idle" || state === "answering") void startListening(false);
}

function onEvenHubEvent(event: EvenHubEvent): void {
  if (event.audioEvent) {
    if (state === "listening") recorder.push(event.audioEvent.audioPcm);
    return;
  }

  // O SDK às vezes normaliza CLICK_EVENT (0) para `undefined`: um evento sem tipo é um toque.
  const textType = event.textEvent ? (event.textEvent.eventType ?? OsEventTypeList.CLICK_EVENT) : undefined;
  const sysType = event.sysEvent
    ? (event.sysEvent.eventType ?? (event.sysEvent.imuData ? undefined : OsEventTypeList.CLICK_EVENT))
    : undefined;

  if (textType === OsEventTypeList.CLICK_EVENT || sysType === OsEventTypeList.CLICK_EVENT) {
    onClick();
  } else if (textType === OsEventTypeList.DOUBLE_CLICK_EVENT || sysType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    if (state === "listening") void stopListening(false);
    else newConversation();
  } else if (sysType === OsEventTypeList.LONG_PRESS_EVENT) {
    void startListening(true);
  } else if (sysType === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) {
    if (pushToTalk) void stopListening(true);
  } else if (
    sysType === OsEventTypeList.FOREGROUND_EXIT_EVENT ||
    sysType === OsEventTypeList.SYSTEM_EXIT_EVENT ||
    sysType === OsEventTypeList.ABNORMAL_EXIT_EVENT
  ) {
    void stopListening(false);
    inFlight?.abort();
  }
}

// ---------- Inicialização ----------

async function connectBridge(): Promise<EvenAppBridge | null> {
  // Fora do app Even (ex.: navegador comum) a ponte nunca fica pronta.
  const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000));
  return Promise.race([waitForEvenAppBridge(), timeout]);
}

async function main(): Promise<void> {
  textForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = textInput.value.trim();
    if (!text || state === "thinking" || state === "listening") return;
    textInput.value = "";
    void sendQuestion({ text });
  });
  resetButton.addEventListener("click", newConversation);

  bridge = await connectBridge();
  if (bridge) {
    glasses = new GlassesDisplay(bridge);
    try {
      await glasses.init("LUZIA · pronta", HELP);
    } catch (err) {
      console.error(err);
      glasses = null;
      phoneStatus.textContent = "Não foi possível desenhar nos óculos.";
    }
    bridge.onEvenHubEvent(onEvenHubEvent);
  }
  idleScreen();
  if (!bridge) phoneStatus.textContent = "Modo navegador: óculos não conectados. Use o campo de texto.";
}

void main();
