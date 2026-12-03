"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { soDigitos, validarCNPJ, validarCPF } from "@/lib/documentos";
import { confereComReceita, normalizarNome } from "@/lib/qsa";
import type { SocioQSA } from "@/lib/consultas";
import { provedorCNPJ } from "@/lib/consultas";
import { atualizarTudo, camposDaReceita, type Passo } from "@/lib/consultas/servico";

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** Consulta o CNPJ no provedor, registra o custo e cria ou atualiza a empresa. */
export async function consultarCNPJ(_: unknown, form: FormData) {
  const s = await exigir(...EQUIPE);
  const cnpj = soDigitos(String(form.get("cnpj") || ""));
  if (!validarCNPJ(cnpj)) return { erro: "CNPJ inválido." };

  const p = provedorCNPJ();
  const r = await p.consultarCNPJ(cnpj);
  const existente = await db.empresa.findUnique({ where: { cnpj } });

  let empresaId = existente?.id;
  if (r.ok && r.dados) {
    const campos = camposDaReceita(r.dados);
    const e = existente
      ? await db.empresa.update({ where: { id: existente.id }, data: campos })
      : await db.empresa.create({ data: { cnpj, ...campos } });
    empresaId = e.id;
  }
  await db.consulta.create({
    data: {
      tipo: "CNPJ_RECEITA",
      provedor: r.provedor,
      documento: cnpj,
      sucesso: r.ok,
      custo: r.custo,
      erro: r.erro,
      resposta: (r.dados?.bruto ?? undefined) as Prisma.InputJsonValue | undefined,
      empresaId,
      usuarioId: s.id,
    },
  });
  if (!r.ok) return { erro: r.erro ?? "Não foi possível consultar." };
  // Depois de responder, já roda certidões, crédito do CNPJ e CPF dos sócios autorizados.
  // O cache de cada consulta evita cobrar de novo o que ainda está válido.
  const id = empresaId!;
  after(async () => {
    try {
      await atualizarTudo(id, s.id);
      revalidatePath(`/empresas/${id}`);
      revalidatePath("/");
    } catch (e) {
      console.error("consultas automáticas após cadastro:", (e as Error).message);
    }
  });
  revalidatePath("/empresas");
  redirect(`/empresas/${id}?consultando=1`);
}

export async function salvarEmpresa(id: string, _: unknown, form: FormData) {
  await exigir(...EQUIPE);
  const capital = txt(form, "capitalSocial");
  await db.empresa.update({
    where: { id },
    data: {
      nomeFantasia: txt(form, "nomeFantasia"),
      regimeTributario: txt(form, "regimeTributario"),
      inscricaoEstadual: txt(form, "inscricaoEstadual"),
      inscricaoMunicipal: txt(form, "inscricaoMunicipal"),
      email: txt(form, "email"),
      telefone: txt(form, "telefone"),
      siteUrl: txt(form, "siteUrl"),
      instagram: txt(form, "instagram"),
      capitalSocial: capital ? Number(capital.replace(/\./g, "").replace(",", ".")) : null,
      observacoes: txt(form, "observacoes"),
    },
  });
  revalidatePath(`/empresas/${id}`);
  return { ok: "Dados salvos." };
}

export async function vincularSocio(empresaId: string, form: FormData) {
  await exigir(...EQUIPE);
  const socioId = String(form.get("socioId") || "");
  if (!socioId) return;
  const part = txt(form, "participacao");
  await db.empresaSocio.upsert({
    where: { empresaId_socioId: { empresaId, socioId } },
    update: { qualificacao: txt(form, "qualificacao"), participacao: part ? Number(part.replace(",", ".")) : null },
    create: { empresaId, socioId, qualificacao: txt(form, "qualificacao"), participacao: part ? Number(part.replace(",", ".")) : null },
  });
  revalidatePath(`/empresas/${empresaId}`);
}

export async function desvincularSocio(empresaId: string, socioId: string) {
  await exigir(...EQUIPE);
  await db.empresaSocio.delete({ where: { empresaId_socioId: { empresaId, socioId } } });
  revalidatePath(`/empresas/${empresaId}`);
}

/** Exclui a empresa e tudo ligado a ela (financeiro, certidões, vínculos). Só administrador. */
export async function excluirEmpresa(id: string) {
  await exigir("ADMIN");
  await db.empresa.delete({ where: { id } });
  revalidatePath("/empresas");
  redirect("/empresas");
}

/**
 * Atualiza Receita, certidões, crédito do CNPJ e CPF dos sócios (com consentimento).
 * forcar=true ignora o cache e paga de novo as consultas.
 */
export async function atualizarConsultas(empresaId: string, forcar: boolean): Promise<{ passos: Passo[] }> {
  const s = await exigir(...EQUIPE);
  const passos = await atualizarTudo(empresaId, s.id, forcar);
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath("/");
  return { passos };
}

/**
 * Cadastra e vincula um sócio que aparece no quadro da Receita. A Receita só mostra parte do CPF,
 * então a equipe informa o CPF completo e o sistema confere com os dígitos que a Receita mostra.
 */
export async function cadastrarSocioDaReceita(empresaId: string, indice: number, _: unknown, form: FormData) {
  await exigir(...EQUIPE);
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  const q = ((e.dadosReceita as { qsa?: SocioQSA[] } | null)?.qsa ?? [])[indice];
  if (!q) return { erro: "Sócio não encontrado no quadro da Receita. Atualize as consultas." };
  const cpf = soDigitos(String(form.get("cpf") || ""));
  if (!validarCPF(cpf)) return { erro: "CPF inválido." };
  if (!confereComReceita(cpf, q.documento)) return { erro: "Este CPF não bate com o que a Receita mostra para este sócio." };
  const existente = await db.socio.findUnique({ where: { cpf } });
  if (existente && normalizarNome(existente.nome) !== normalizarNome(q.nome)) return { erro: `Este CPF já está cadastrado para ${existente.nome}.` };
  const socio = existente ?? (await db.socio.create({ data: { cpf, nome: q.nome, situacaoCredito: "NAO_CONSULTADO" } }));
  await db.empresaSocio.upsert({
    where: { empresaId_socioId: { empresaId, socioId: socio.id } },
    update: {},
    create: { empresaId, socioId: socio.id, qualificacao: q.qualificacao ?? null, dataEntrada: q.dataEntrada ? new Date(q.dataEntrada) : null },
  });
  revalidatePath(`/empresas/${empresaId}`);
  return { ok: `${q.nome} cadastrado e vinculado.` };
}
