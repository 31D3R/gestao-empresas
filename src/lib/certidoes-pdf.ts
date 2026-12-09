import type { SituacaoCertidao, TipoCertidao } from "@prisma/client";
import { soDigitos } from "@/lib/documentos";

/**
 * Lê o PDF oficial de uma certidão e tira dele situação, validade, emissão e código.
 * Só aceita PDF com texto (o que os sites oficiais geram). Print entra por outro caminho (enviarPrintCertidao), sem leitura:
 * pode ser editado e a leitura por imagem erra mais.
 */

export const TAMANHO_MAX_PDF = 3 * 1024 * 1024;
export const TAMANHO_MAX_PRINT = 4 * 1024 * 1024;

/** Tipo da imagem pelos primeiros bytes (não confia na extensão nem no navegador). */
export function tipoImagem(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export interface LidoDoPdf {
  tipo?: TipoCertidao;
  situacao?: SituacaoCertidao;
  emitidaEm?: Date;
  validade?: Date;
  codigo?: string;
  cnpjConfere: boolean;
}

/** Texto sem acento, em maiúsculas e com espaços simples. */
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ");

const DATA = String.raw`(\d{2})\s*/\s*(\d{2})\s*/\s*(\d{4})`;
const data = (m: RegExpMatchArray | null, i = 1) => {
  if (!m) return undefined;
  const d = new Date(`${m[i + 2]}-${m[i + 1]}-${m[i]}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

export function ehPdf(buf: Uint8Array) {
  return buf.length > 5 && String.fromCharCode(...buf.slice(0, 5)) === "%PDF-";
}

export async function textoDoPdf(buf: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

function tipoPorTexto(t: string): TipoCertidao | undefined {
  if (/DEBITOS TRABALHISTAS|CNDT|TRIBUNAL SUPERIOR DO TRABALHO/.test(t)) return "TRABALHISTA";
  if (/CERTIFICADO DE REGULARIDADE DO FGTS|\bCRF\b/.test(t)) return "FGTS";
  if (/TRIBUTOS FEDERAIS|DIVIDA ATIVA DA UNIAO|RECEITA FEDERAL|PGFN/.test(t)) return "FEDERAL";
  // Estadual antes de Municipal: o endereço na certidão estadual traz "Município"
  if (/SECRETARIA DE ESTADO D[AE] FAZENDA|FAZENDA (PUBLICA )?ESTADUAL|SEFAZ|CDT\b/.test(t)) return "ESTADUAL";
  if (/PREFEITURA|FAZENDA MUNICIPAL|TRIBUTOS MUNICIPAIS|DEBITOS MUNICIPAIS|MUNICIPIO DE [A-Z]/.test(t)) return "MUNICIPAL";
  // Termos mais genéricos do estado só depois da prefeitura (certidão municipal também cita o estado)
  if (/GOVERNO DO ESTADO|FAZENDA DO ESTADO|RECEITA ESTADUAL/.test(t)) return "ESTADUAL";
  return undefined;
}

function situacaoPorTexto(t: string, tipo?: TipoCertidao): SituacaoCertidao | undefined {
  if (/POSITIVA,? COM EFEITOS? DE NEGATIVA/.test(t)) return "POSITIVA_COM_EFEITO_NEGATIVA";
  // O CRF só é emitido quando a empresa está regular
  if (tipo === "FGTS" && /CERTIFICADO DE REGULARIDADE/.test(t) && !/IRREGULAR/.test(t)) return "NEGATIVA";
  // O corpo vale mais que o título: a de BH se chama "Certidão Negativa de Débito" mesmo quando "CONSTA(M) ... DEBITOS"
  if (tipo === "MUNICIPAL" && /NAO CONSTA(?:\(M\)|M)?\s.{0,120}?DEBITO/.test(t)) return "NEGATIVA";
  if (tipo === "MUNICIPAL" && /\bCONSTA(?:\(M\)|M)?\s.{0,120}?DEBITO/.test(t)) return "POSITIVA";
  if (/CERTIDAO (NEGATIVA|DE DEBITOS TRIBUTARIOS NEGATIVA)|CDT NEGATIVA|\bNEGATIVA DE DEBITOS\b/.test(t)) return "NEGATIVA";
  if (/CERTIDAO POSITIVA|CDT POSITIVA|\bPOSITIVA DE DEBITOS\b|CONSTAM DEBITOS/.test(t)) return "POSITIVA";
  return undefined;
}

export function interpretarTextoCertidao(bruto: string, cnpj: string): LidoDoPdf {
  const t = normalizar(bruto);
  const tipo = tipoPorTexto(t);
  const doc = soDigitos(cnpj);
  const digitos = soDigitos(bruto);
  const raiz = `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}`;
  // CNPJ completo, ou só a raiz (certidões federais valem para a empresa toda)
  const cnpjConfere = doc.length === 14 && (digitos.includes(doc) || bruto.includes(raiz));

  // Validade: "Válida até dd/mm/aaaa", "Validade: dd/mm/aaaa a dd/mm/aaaa" (CRF) ou "Validade: dd/mm/aaaa"
  const faixa = t.match(new RegExp(`VALIDADE:?\\s*${DATA}\\s*A\\s*${DATA}`));
  const validade =
    data(faixa, 4) ??
    data(t.match(new RegExp(`VALID[AO] ATE:?\\s*(?:O DIA\\s*)?${DATA}`))) ??
    data(t.match(new RegExp(`(?:DATA DE )?VALIDADE:?\\s*${DATA}`)));

  const emitidaEm =
    data(faixa) ??
    data(t.match(new RegExp(`EMITIDA (?:AS|EM)[^/]{0,40}?(?:DIA\\s*)?${DATA}`))) ??
    data(t.match(new RegExp(`(?:EXPEDICAO|EMISSAO|EMITIDA EM|DATA DE EMISSAO|DATA DA EMISSAO):?\\s*${DATA}`)));

  // O código sempre tem algum dígito; "Certidão nº" exige o "nº"/":" para não pegar "Certidão Negativa"
  const cod = t.match(
    /(?:CODIGO DE CONTROLE(?: DA CERTIDAO)?|CODIGO DE AUTENTICACAO|CODIGO DE VERIFICACAO|CERTIFICACAO NUMERO|CERTIDAO N[º°O]\.?|CERTIDAO NUMERO|NUMERO DA CERTIDAO)\s*:?\s*([A-Z0-9./-]*\d[A-Z0-9./-]*)/,
  );
  const codigo = cod && cod[1].length >= 6 ? cod[1].replace(/[./-]+$/, "") : undefined;

  return { tipo, situacao: situacaoPorTexto(t, tipo), emitidaEm, validade, codigo, cnpjConfere };
}
