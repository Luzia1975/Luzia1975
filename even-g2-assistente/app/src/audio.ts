/** Formato entregue pelo SDK: PCM 16 kHz, 16 bits com sinal, little-endian, mono. */
export const SAMPLE_RATE = 16_000;
const BYTES_PER_SAMPLE = 2;

/** Acumula os pedaços de PCM recebidos dos microfones enquanto a pessoa fala. */
export class PcmRecorder {
  private chunks: Uint8Array[] = [];
  private bytes = 0;

  push(chunk: Uint8Array): void {
    this.chunks.push(chunk);
    this.bytes += chunk.length;
  }

  get durationSeconds(): number {
    return this.bytes / (SAMPLE_RATE * BYTES_PER_SAMPLE);
  }

  reset(): void {
    this.chunks = [];
    this.bytes = 0;
  }

  /** Junta tudo num arquivo WAV (cabeçalho RIFF de 44 bytes + PCM). */
  toWav(): Uint8Array {
    const dataSize = this.bytes - (this.bytes % BYTES_PER_SAMPLE);
    const wav = new Uint8Array(44 + dataSize);
    const view = new DataView(wav.buffer);
    const ascii = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    };

    ascii(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    ascii(8, "WAVE");
    ascii(12, "fmt ");
    view.setUint32(16, 16, true); // tamanho do bloco fmt
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * BYTES_PER_SAMPLE, true); // byte rate
    view.setUint16(32, BYTES_PER_SAMPLE, true); // block align
    view.setUint16(34, 16, true); // bits por amostra
    ascii(36, "data");
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (const chunk of this.chunks) {
      const room = 44 + dataSize - offset;
      if (room <= 0) break;
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk;
      wav.set(part, offset);
      offset += part.length;
    }
    return wav;
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}
