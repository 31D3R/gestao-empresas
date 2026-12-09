import path from "node:path";

/**
 * Lê o texto de um print (PNG, JPG ou WebP) com o Tesseract, no próprio servidor.
 * Sem serviço pago e sem baixar nada: o idioma português vem do pacote @tesseract.js-data/por.
 * A imagem é ampliada e passada para tons de cinza antes, o que ajuda com texto colorido.
 */
export async function textoDaImagem(buf: Uint8Array): Promise<string> {
  const sharp = (await import("sharp")).default;
  const img = sharp(Buffer.from(buf), { limitInputPixels: 40_000_000 });
  const meta = await img.metadata();
  const largura = meta.width ?? 1000;
  // Ampliar prints pequenos (texto de tela costuma ter 12-14 px); limita para não estourar memória
  const fator = largura < 1600 ? Math.min(3, 2400 / largura) : 1;
  const preparada = await img
    .resize({ width: Math.round(largura * fator) })
    .grayscale()
    .normalize()
    .png()
    .toBuffer();

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por", 1, {
    langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/por/4.0.0_best_int"),
    cacheMethod: "none",
    gzip: true,
  });
  try {
    const r = await worker.recognize(preparada);
    return r.data.text;
  } finally {
    await worker.terminate();
  }
}
