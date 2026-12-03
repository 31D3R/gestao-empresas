"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { removerVinculo, salvarVinculo } from "@/lib/vinculos";
import { exigir, EQUIPE } from "@/lib/auth";
import { soDigitos, validarCPF } from "@/lib/documentos";
import { consultarCadastroCPF, consultarCreditoSocio } from "@/lib/consultas/servico";
import { normalizarNome, procurarCPFnosQSA, vincularSociosDaReceita } from "@/lib/qsa";
import type { SocioQSA } from "@/lib/consultas";
import { TEXTO_CONSENTIMENTO } from "@/lib/lgpd";
import { DIAS_CONVITE, hashCodigo, novoCodigo } from "@/lib/convite";
import { urlApp } from "@/lib/presenca/instagram";
import { headers } from "next/headers";

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const dataOuNull = (v: string | null) => (v ? new Date(v) : null);

function camposSocio(form: FormData) {
  const renda = txt(form, "rendaMensal");
  return {
    nome: String(form.get("nome") || "").trim(),
    rg: txt(form, "rg"),
    dataNascimento: dataOuNull(txt(form, "dataNascimento")),
    estadoCivil: txt(form, "estadoCivil"),
    profissao: txt(form, "profissao"),
    nomeMae: txt(form, "nomeMae"),
    email: txt(form, "email"),
    telefone: txt(form, "telefone"),
    cep: txt(form, "cep"),
    logradouro: txt(form, "logradouro"),
    numero: txt(form, "numero"),
    complemento: txt(form, "complemento"),
    bairro: txt(form, "bairro"),
    municipio: txt(form, "municipio"),
    uf: txt(form, "uf"),
    rendaMensal: renda ? Number(renda.replace(/\./g, "").replace(",", ".")) : null,
    observacoes: txt(form, "observacoes"),
  };
}

/**
 * Novo sócio só com o CPF (pedido do Elder, 03/12): busca os dados cadastrais no bureau (R$ 0,16),
 * completa o nome pelo quadro da Receita se preciso, cadastra, liga às empresas e consulta o nome limpo.
 * Só pede o nome quando nem o bureau nem a Receita trazem.
 */
export async function cadastrarPorCPF(cpfDigitado: string, consentiu: boolean, nomeDigitado?: string) {
  const u = await exigir(...EQUIPE);
  const cpf = soDigitos(cpfDigitado);
  if (!validarCPF(cpf)) return { erro: "CPF inválido. Confira os números." };
  const existente = await db.socio.findUnique({ where: { cpf }, select: { id: true, nome: true } });
  if (existente) return { existente };

  const nomeManual = (nomeDigitado ?? "").trim();
  const cad = nomeManual ? null : await consultarCadastroCPF(cpf, u.id);
  const d = cad?.ok ? cad.dados : undefined;
  const achados = await procurarCPFnosQSA(cpf);
  const nomesQSA = [...new Set(achados.map((a) => normalizarNome(a.nome)))];
  const nome = nomeManual || d?.nome || (nomesQSA.length === 1 ? achados[0].nome : "");
  if (!nome) return { pedirNome: true, aviso: cad && !cad.ok ? `O bureau não trouxe os dados (${cad.erro}).` : "O bureau não trouxe o nome." };

  // Outro clique pode ter cadastrado o mesmo CPF enquanto o bureau respondia
  if (await db.socio.findUnique({ where: { cpf } })) return { erro: "Este CPF acabou de ser cadastrado. Abra a lista de sócios." };
  const novo = await db.socio.create({
    data: {
      cpf, nome,
      dataNascimento: d?.dataNascimento ? new Date(d.dataNascimento) : null,
      nomeMae: d?.nomeMae ?? null, email: d?.email ?? null, telefone: d?.telefone ?? null,
      cep: d?.cep ?? null, logradouro: d?.logradouro ?? null, numero: d?.numero ?? null, complemento: d?.complemento ?? null,
      bairro: d?.bairro ?? null, municipio: d?.municipio ?? null, uf: d?.uf ?? null,
      consentimentoConsulta: consentiu,
      consentimentoEm: consentiu ? new Date() : null,
      consentimentoTexto: consentiu ? TEXTO_CONSENTIMENTO : null,
      consentimentoOrigem: consentiu ? "EQUIPE" : null,
      situacaoCredito: "NAO_CONSULTADO",
    },
  });
  if (cad?.consultaId) await db.consulta.update({ where: { id: cad.consultaId }, data: { socioId: novo.id } });
  // Liga às empresas cujo quadro da Receita mostra este sócio (mesmo nome e dígitos do meio do CPF)
  for (const empresaId of new Set(achados.map((a) => a.empresaId))) {
    const e = await db.empresa.findUnique({ where: { id: empresaId }, select: { dadosReceita: true } });
    await vincularSociosDaReceita(empresaId, (e?.dadosReceita as { qsa?: SocioQSA[] } | null)?.qsa ?? []);
  }
  const credito = await consultarCreditoSocio(novo.id, u.id, true);
  revalidatePath("/socios");
  return { id: novo.id, credito: credito.msg };
}

export async function salvarSocio(id: string | null, _: unknown, form: FormData) {
  await exigir(...EQUIPE);
  const campos = camposSocio(form);
  if (!campos.nome) return { erro: "Informe o nome." };
  const consentiu = form.get("consentimento") === "on";

  if (!id) {
    const cpf = soDigitos(String(form.get("cpf") || ""));
    if (!validarCPF(cpf)) return { erro: "CPF inválido." };
    if (await db.socio.findUnique({ where: { cpf } })) return { erro: "Já existe sócio com este CPF." };
    const novo = await db.socio.create({
      data: {
        cpf,
        ...campos,
        consentimentoConsulta: consentiu,
        consentimentoEm: consentiu ? new Date() : null,
        consentimentoTexto: consentiu ? TEXTO_CONSENTIMENTO : null,
        consentimentoOrigem: consentiu ? "EQUIPE" : null,
        situacaoCredito: "NAO_CONSULTADO",
      },
    });
    redirect(`/socios/${novo.id}`);
  }

  const atual = await db.socio.findUniqueOrThrow({ where: { id } });
  await db.socio.update({
    where: { id },
    data: {
      ...campos,
      ...(consentiu && !atual.consentimentoConsulta
        ? { consentimentoConsulta: true, consentimentoEm: new Date(), consentimentoTexto: TEXTO_CONSENTIMENTO, consentimentoOrigem: "EQUIPE", consentimentoIp: null, consentimentoAgente: null }
        : {}),
      ...(!consentiu && atual.consentimentoConsulta ? { consentimentoConsulta: false } : {}),
    },
  });
  revalidatePath(`/socios/${id}`);
  return { ok: "Dados salvos." };
}

/** Consulta de crédito do CPF (clique explícito: ignora o cache). Só roda com consentimento registrado. */
export async function consultarCredito(id: string) {
  const s = await exigir(...EQUIPE);
  const r = await consultarCreditoSocio(id, s.id, true);
  revalidatePath(`/socios/${id}`);
  return r.ok ? { ok: `Consulta realizada: ${r.msg}.` } : { erro: r.msg };
}

/** Exclui o sócio, seus vínculos com empresas e o acesso dele ao portal. Só administrador. */
export async function excluirSocio(id: string) {
  await exigir("ADMIN");
  await db.$transaction([
    db.usuario.deleteMany({ where: { socioId: id, perfil: "SOCIO" } }),
    db.socio.delete({ where: { id } }),
  ]);
  revalidatePath("/socios");
  redirect("/socios");
}

/** Gera o link para o próprio sócio autorizar a consulta (vale 7 dias, um uso). Gerar de novo invalida o anterior. */
export async function gerarConvite(socioId: string) {
  await exigir(...EQUIPE);
  const codigo = novoCodigo();
  await db.socio.update({
    where: { id: socioId },
    data: { conviteHash: hashCodigo(codigo), conviteExpira: new Date(Date.now() + DIAS_CONVITE * 864e5) },
  });
  revalidatePath(`/socios/${socioId}`);
  return { url: `${urlApp()}/autorizar/${codigo}` };
}

/** Página pública: o sócio aceita o termo. Registra data, IP e navegador (prova do consentimento). */
export async function aceitarConvite(codigo: string, _: unknown, form: FormData) {
  if (form.get("aceito") !== "on") return { erro: "Marque a caixa para autorizar." };
  const s = await db.socio.findUnique({ where: { conviteHash: hashCodigo(codigo) } });
  if (!s || !s.conviteExpira || s.conviteExpira < new Date()) return { erro: "Link inválido ou vencido. Peça um novo à equipe." };
  const h = await headers();
  await db.socio.update({
    where: { id: s.id },
    data: {
      consentimentoConsulta: true,
      consentimentoEm: new Date(),
      consentimentoTexto: TEXTO_CONSENTIMENTO,
      consentimentoOrigem: "LINK",
      consentimentoIp: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
      consentimentoAgente: (h.get("user-agent") ?? "").slice(0, 300) || null,
      conviteHash: null,
      conviteExpira: null,
    },
  });
  revalidatePath(`/socios/${s.id}`);
  redirect("/autorizar/concluido");
}

/** Página do sócio: "Vincular empresa" (mesmo vínculo que a empresa faz com o sócio). */
export async function vincularEmpresa(socioId: string, form: FormData) {
  await exigir(...EQUIPE);
  await salvarVinculo(String(form.get("empresaId") || ""), socioId, form);
}

export async function desvincularEmpresa(socioId: string, empresaId: string) {
  await exigir(...EQUIPE);
  await removerVinculo(empresaId, socioId);
}
