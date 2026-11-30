import {
  CreateStartUpPageContainer,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import { clamp, forGlasses } from "./text";

// Tela de cada lente: 576 x 288 px. Uma linha de status no topo e o corpo abaixo.
const STATUS = { id: 1, name: "status" };
const BODY = { id: 2, name: "body" };

/** Desenha nas lentes; atualizações de texto são agrupadas para não sobrecarregar o Bluetooth. */
export class GlassesDisplay {
  private pendingBody: string | null = null;
  private flushTimer: number | null = null;
  private lastStatus = "";

  constructor(private readonly bridge: EvenAppBridge) {}

  async init(status: string, body: string): Promise<void> {
    this.lastStatus = status;
    const page = {
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({
          xPosition: 0,
          yPosition: 0,
          width: 576,
          height: 40,
          paddingLength: 4,
          borderWidth: 0,
          containerID: STATUS.id,
          containerName: STATUS.name,
          content: forGlasses(status),
          textColor: 2,
          isEventCapture: 0,
        }),
        new TextContainerProperty({
          xPosition: 0,
          yPosition: 44,
          width: 576,
          height: 244,
          paddingLength: 6,
          borderWidth: 1,
          borderColor: 5,
          borderRadius: 6,
          containerID: BODY.id,
          containerName: BODY.name,
          content: clamp(forGlasses(body), 1000),
          textColor: 4,
          // Recebe os toques; se o texto não couber, o firmware rola com deslizes.
          isEventCapture: 1,
        }),
      ],
    };
    const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page));
    if (result === StartUpPageCreateResult.success) return;

    // A tela inicial só pode ser criada uma vez por sessão; se a página do app
    // recarregou, reconstruímos a tela existente.
    const rebuilt = await this.bridge.rebuildPageContainer(new RebuildPageContainer(page));
    if (!rebuilt) {
      throw new Error(`Não foi possível criar a tela nos óculos (código ${result}).`);
    }
  }

  async setStatus(status: string): Promise<void> {
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    await this.bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: STATUS.id,
        containerName: STATUS.name,
        content: forGlasses(status),
      }),
    );
  }

  /** Atualiza o corpo no máximo a cada 300 ms (útil durante o streaming da resposta). */
  setBody(body: string, immediate = false): void {
    this.pendingBody = body;
    if (immediate) {
      void this.flush();
      return;
    }
    if (this.flushTimer === null) {
      this.flushTimer = window.setTimeout(() => void this.flush(), 300);
    }
  }

  private async flush(): Promise<void> {
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    const body = this.pendingBody;
    this.pendingBody = null;
    if (body === null) return;
    await this.bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: BODY.id,
        containerName: BODY.name,
        content: clamp(forGlasses(body)),
      }),
    );
  }
}
