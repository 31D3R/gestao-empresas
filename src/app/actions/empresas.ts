"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { removerVinculo, salvarVinculo } from "@/lib/vinculos";
import { exigir, EQUIPE } from "@/lib/auth";
import { soDigitos, validarCNPJ, validarCPF } from "@/lib/documentos";
import { confereComReceita, normalizarNome } from "@/lib/qsa";
import type { SocioQSA } from "@/lib/consultas";
import { provedorCNPJ } from "@/lib/consultas";
import { camposDaReceita, prepararCertidoes, prepararConsultas } from "@/lib/consultas/servico";
import { rodarEmSegundoPlano, tentarCertidoesEmSegundoPlano } from "@/lib/consultas/segundo-plano";
import { TIPOS_CERTIDAO } from "@/lib/certidoes";
import type { TipoCertidao } from "@prisma/client";

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** Consulta o CNPJ no provedor, registra o custo e cria ou atualiza a empresa. */
/**
 * Consulta o CNPJ e grava o resultado. Vindo da aba Empresas (`vincular`), já entra na lista de empresas;
 * vindo da aba Consultas, fica só como consulta até alguém clicar em "Vincular".
 */
export async function consultarCNPJ(vincular: boolean, _: unknown, form: FormData) {
  const s = await exigir(...EQUIPE);
  const cnpj = soDigitos(String(form.get("cnpj") || ""));
  if (!validarCNPJ(cnpj)) return { erro: "CNPJ inválido." };

  const p = provedorCNPJ();
  const r = await p.consultarCNPJ(cnpj);
  const existente = await db.empresa.findUnique({ where: { cnpj } });

  let empresaId = existente?.id;
  if (r.ok && r.dados) {
    const campos = camposDaReceita(r.dados);
    const vinculo = vincular && !existente?.vinculada ? { vinculada: true, vinculadaEm: new Date() } : {};
    const e = existente
      ? await db.empresa.update({ where: { id: existente.id }, data: { ...campos, ...vinculo } })
      : await db.empresa.create({ data: { cnpj, ...campos, ...vinculo } });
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
  // Já marca o que vai ser consultado e, depois de responder, roda tudo em segundo plano.
  // O cache de cada consulta evita cobrar de novo o que ainda está válido.
  const id = empresaId!;
  if (await prepararConsultas(id)) rodarEmSegundoPlano(id, s.id, false);
  revalidatePath("/empresas");
  revalidatePath("/consultas");
  // Vinculada abre na aba Empresas; só consultada abre dentro de Consultas e custos
  redirect(vincular ? `/empresas/${id}` : `/consultas/${id}`);
}

/** Botão "Vincular": a empresa consultada passa a aparecer na aba Empresas. */
export async function vincularEmpresa(id: string) {
  await exigir(...EQUIPE);
  await db.empresa.update({ where: { id }, data: { vinculada: true, vinculadaEm: new Date() } });
  for (const r of ["/empresas", "/consultas", `/empresas/${id}`, `/consultas/${id}`, "/", "/relatorios", "/marketing"]) revalidatePath(r);
}

/** Tira da aba Empresas sem apagar nada: consultas, certidões e financeiro continuam, e ela volta para a aba Consultas. */
export async function desvincularEmpresa(id: string) {
  await exigir(...EQUIPE);
  await db.empresa.update({ where: { id }, data: { vinculada: false, vinculadaEm: null } });
  for (const r of ["/empresas", "/consultas", `/empresas/${id}`, `/consultas/${id}`, "/", "/relatorios", "/marketing"]) revalidatePath(r);
  redirect(`/consultas/${id}`);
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
  revalidatePath(`/consultas/${id}`);
  return { ok: "Dados salvos." };
}

export async function vincularSocio(empresaId: string, form: FormData) {
  await exigir(...EQUIPE);
  await salvarVinculo(empresaId, String(form.get("socioId") || ""), form);
}

export async function desvincularSocio(empresaId: string, socioId: string) {
  await exigir(...EQUIPE);
  await removerVinculo(empresaId, socioId);
}

/** Exclui a empresa e tudo ligado a ela (financeiro, certidões, vínculos). Só administrador. */
export async function excluirEmpresa(id: string) {
  await exigir("ADMIN");
  await db.empresa.delete({ where: { id } });
  revalidatePath("/empresas");
  redirect("/empresas");
}

/** Botão "Atualizar consultas": começa na hora e responde sem esperar os órgãos. */
export async function iniciarConsultas(empresaId: string, forcar: boolean): Promise<{ iniciou: boolean }> {
  const s = await exigir(...EQUIPE);
  const iniciou = await prepararConsultas(empresaId, forcar);
  if (iniciou) rodarEmSegundoPlano(empresaId, s.id, forcar);
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath(`/consultas/${empresaId}`);
  return { iniciou };
}

/** Botão "Tentar de novo" das certidões que não saíram: só as escolhidas, na hora, sem esperar o órgão. */
export async function tentarCertidoes(empresaId: string, pedidas: string[]): Promise<{ iniciou: boolean; aviso?: string }> {
  const s = await exigir(...EQUIPE);
  const validos = new Set<string>(TIPOS_CERTIDAO.map((t) => t.tipo));
  const tipos = [...new Set(pedidas)].filter((t) => validos.has(t)) as TipoCertidao[];
  if (!tipos.length) return { iniciou: false, aviso: "Nenhuma certidão para tentar de novo." };
  const prontas = await prepararCertidoes(empresaId, tipos);
  if (prontas === null) return { iniciou: false, aviso: "Já tem uma consulta em andamento para esta empresa. Aguarde terminar." };
  if (!prontas.length) return { iniciou: false, aviso: "Nada para tentar: a certidão já está em dia ou não tem emissão automática (emita no site oficial e envie o PDF)." };
  tentarCertidoesEmSegundoPlano(empresaId, s.id, prontas);
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath(`/consultas/${empresaId}`);
  return { iniciou: true };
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
  revalidatePath(`/consultas/${empresaId}`);
  return { ok: `${q.nome} cadastrado e vinculado.` };
}
