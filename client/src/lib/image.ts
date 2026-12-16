// Prepara uma imagem pra virar carta: recorta no formato da carta (5:7, centralizado)
// e reduz pra 500x700. Assim qualquer print ou foto serve, e o banco não enche.

const CARD_W = 500;
const CARD_H = 700;
const MAX_GIF_BYTES = 3 * 1024 * 1024;

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Não consegui ler o arquivo"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Esse arquivo não parece ser uma imagem"));
    img.src = src;
  });
}

export async function prepareCardImage(file: Blob): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem");

  // GIF animado perderia a animação no canvas: manda como está, se couber.
  if (file.type === "image/gif") {
    if (file.size > MAX_GIF_BYTES) throw new Error("GIF maior que 3 MB");
    return readAsDataUrl(file);
  }

  const img = await loadImage(await readAsDataUrl(file));
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d")!;

  // "cover": preenche a carta toda cortando as sobras
  const scale = Math.max(CARD_W / img.width, CARD_H / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (CARD_W - w) / 2, (CARD_H - h) / 2, w, h);

  const webp = canvas.toDataURL("image/webp", 0.88);
  // Navegador sem WEBP devolve PNG: aí usa JPEG, que é bem menor.
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.88);
}

/** Nome da carta a partir do nome do arquivo: "victor_gomes-bravo.png" → "Victor Gomes Bravo". */
export function nameFromFilename(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_\-.]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase())
    .slice(0, 80) || "Carta nova";
}
