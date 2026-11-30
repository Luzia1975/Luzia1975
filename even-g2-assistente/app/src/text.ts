const STRIP_ACCENTS = String(import.meta.env.VITE_STRIP_ACCENTS ?? "false").toLowerCase() === "true";

/** `textContainerUpgrade` aceita até 2.000 caracteres. */
export const MAX_UPGRADE_CHARS = 1990;

/** Prepara o texto para a fonte dos óculos (sem markdown; acentos opcionais). */
export function forGlasses(text: string): string {
  let out = text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)[*_](\S.*?\S|\S)[*_](?=\s|$)/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*•]\s+/gm, "- ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...");
  if (STRIP_ACCENTS) {
    out = out.normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  return out;
}

/** Corta o texto no limite de uma atualização (o firmware rola o restante na tela). */
export function clamp(text: string, max = MAX_UPGRADE_CHARS): string {
  return text.length <= max ? text : text.slice(0, max - 3) + "...";
}
