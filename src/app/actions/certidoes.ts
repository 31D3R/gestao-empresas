"use server";
import { revalidatePath } from "next/cache";
import type { SituacaoCertidao, TipoCertidao } from "@prisma/client";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { TIPOS_CERTIDAO } from "@/lib/certidoes";
import { ehPdf, interpretarTextoCertidao, TAMANHO_MAX_PDF, TAMANHO_MAX_PRINT, textoDoPdf, tipoImagem } from "@/lib/certidoes-pdf";

export async function registrarCertidao(empresaId: string, form: FormData) {
  await exigir(...EQUIPE);
  const validade = String(form.get("validade") || "");
  await db.certidao.create({
    data: {
      empresaId,
      tipo: String(form.get("tipo")) as TipoCertidao,
      situacao: String(form.get("situacao")) as SituacaoCertidao,
      emitidaEm: new Date(String(form.get("emitidaEm"))),
      validade: validade ? new Date(validade) : null,
      codigo: String(form.get("codigo") || "") || null,
      arquivoUrl: String(form.get("arquivoUrl") || "") || null,
    },
  });
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath("/");
}

export type RespostaPdf = { ok?: boolean; msg?: string } | null;

const NOME_SITUACAO: Record<SituacaoCertidao, string> = {
  NEGATIVA: "Negativa",
  POSITIVA_COM_EFEITO_NEGATIVA: "Positiva com efeito de negativa",
  POSITIVA: "Positiva (com pendência)",
  ERRO: "Não emitida",
};

/**
 * Recebe o PDF oficial da certidão, confere se é desta empresa e deste tipo,
 * e registra situação, emissão, validade e código lidos do próprio PDF.
 */
export async function enviarPdfCertidao(empresaId: string, tipo: TipoCertidao, _: RespostaPdf, form: FormData): Promise<RespostaPdf> {
  const s = await exigir(...EQUIPE);
  const arq = form.get("pdf");
  if (!(arq instanceof File) || arq.size === 0) return { msg: "Escolha o PDF da certidão." };
  if (arq.size > TAMANHO_MAX_PDF) return { msg: "PDF grande demais (máximo 3 MB)." };
  const buf = new Uint8Array(await arq.arrayBuffer());
  if (!ehPdf(buf)) return { msg: "Envie o PDF baixado do site oficial. Para imagem, use \"enviar print\"." };

  const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } });
  if (!empresa) return { msg: "Empresa não encontrada." };

  let texto = "";
  try {
    texto = await textoDoPdf(buf);
  } catch {
    return { msg: "Não consegui abrir este PDF. Baixe de novo no site oficial." };
  }
  if (texto.replace(/\s/g, "").length < 50) return { msg: "Este PDF não tem texto (parece imagem escaneada). Use o PDF original do site." };

  const lido = interpretarTextoCertidao(texto, empresa.cnpj);
  if (!lido.cnpjConfere) return { msg: "O CNPJ desta empresa não aparece no PDF. Confira se é a certidão certa." };
  const nomeTipo = TIPOS_CERTIDAO.find((t) => t.tipo === tipo)?.nome ?? tipo;
  // Sem reconhecer o órgão emissor, não grava: a situação poderia ir para o tipo errado
  if (!lido.tipo) return { msg: `Não reconheci de qual órgão é este PDF. Registre à mão em "Registrar certidão emitida".` };
  if (lido.tipo !== tipo) {
    const outro = TIPOS_CERTIDAO.find((t) => t.tipo === lido.tipo)?.nome ?? lido.tipo;
    return { msg: `Este PDF parece ser da certidão ${outro}, não ${nomeTipo}.` };
  }
  if (!lido.situacao) return { msg: "Não achei no PDF se a certidão é negativa ou positiva. Registre à mão em \"Registrar certidão emitida\"." };

  const c = await db.certidao.create({
    data: {
      empresaId,
      tipo,
      situacao: lido.situacao,
      emitidaEm: lido.emitidaEm ?? new Date(),
      validade: lido.validade ?? null,
      codigo: lido.codigo ?? null,
      mensagem: `Lida do PDF enviado por ${s.nome}`,
      arquivo: { create: { nome: arq.name.slice(0, 200) || "certidao.pdf", conteudo: buf, enviadoPor: s.nome } },
    },
  });
  await db.certidao.update({ where: { id: c.id }, data: { arquivoUrl: `/api/certidoes/${c.id}/arquivo` } });
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath("/");
  const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  return {
    ok: true,
    msg: `${nomeTipo}: ${NOME_SITUACAO[lido.situacao]}${lido.validade ? `, válida até ${fmt(lido.validade)}` : ", sem validade no PDF (confira)"}.`,
  };
}

const SITUACOES_PRINT: SituacaoCertidao[] = ["NEGATIVA", "POSITIVA_COM_EFEITO_NEGATIVA", "POSITIVA"];

/**
 * Recebe um print (PNG, JPG ou WebP) da certidão. O sistema não lê imagem:
 * quem envia informa a situação e a validade. Fica marcado como print, que não é o documento oficial.
 */
export async function enviarPrintCertidao(empresaId: string, tipo: TipoCertidao, _: RespostaPdf, form: FormData): Promise<RespostaPdf> {
  const s = await exigir(...EQUIPE);
  const arq = form.get("print");
  if (!(arq instanceof File) || arq.size === 0) return { msg: "Escolha a imagem do print." };
  if (arq.size > TAMANHO_MAX_PRINT) return { msg: "Imagem grande demais (máximo 4 MB)." };
  const buf = new Uint8Array(await arq.arrayBuffer());
  const mime = tipoImagem(buf);
  if (!mime) return { msg: "Envie uma imagem PNG, JPG ou WebP." };
  const situacao = String(form.get("situacao") || "") as SituacaoCertidao;
  if (!SITUACOES_PRINT.includes(situacao)) return { msg: "Escolha a situação que aparece no print." };
  const v = String(form.get("validade") || "");
  const validade = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : null;
  if (validade && Number.isNaN(validade.getTime())) return { msg: "Validade inválida." };

  const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
  if (!empresa) return { msg: "Empresa não encontrada." };

  const ext = mime.split("/")[1];
  const c = await db.certidao.create({
    data: {
      empresaId,
      tipo,
      situacao,
      emitidaEm: new Date(),
      validade,
      mensagem: `Print enviado por ${s.nome} (situação informada por quem enviou; não é o documento oficial)`,
      arquivo: { create: { nome: (arq.name || `print.${ext}`).slice(0, 200), conteudo: buf, enviadoPor: s.nome, tipoMime: mime } },
    },
  });
  await db.certidao.update({ where: { id: c.id }, data: { arquivoUrl: `/api/certidoes/${c.id}/arquivo` } });
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath("/");
  const nomeTipo = TIPOS_CERTIDAO.find((t) => t.tipo === tipo)?.nome ?? tipo;
  return { ok: true, msg: `${nomeTipo}: print salvo como ${NOME_SITUACAO[situacao].toLowerCase()}.` };
}
