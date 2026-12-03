import { db } from "@/lib/db";
import { soDigitos } from "@/lib/documentos";
import type { SocioQSA } from "@/lib/consultas";

/** Nome sem acento, caixa e espaços extras, para comparar com o que veio da Receita. */
export const normalizarNome = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

/** A Receita mostra o CPF do sócio mascarado: ***123456**. Devolve os 6 dígitos do meio, se houver. */
export const meioCPF = (doc?: string) => {
  const m = (doc ?? "").match(/^\*{3}(\d{6})\*{2}$/);
  return m ? m[1] : null;
};

/** CPF completo bate com o mascarado da Receita? (sem máscara, aceita qualquer CPF válido) */
export const confereComReceita = (cpf: string, doc?: string) => {
  const meio = meioCPF(doc);
  return !meio || soDigitos(cpf).slice(3, 9) === meio;
};

export const ehPessoaFisica = (q: SocioQSA) => !q.documento || /^\*{3}\d{6}\*{2}$/.test(q.documento);

/**
 * Liga à empresa os sócios da Receita que já existem no cadastro (mesmo nome e mesmos dígitos do meio do CPF).
 * Não cria sócio sozinho: a Receita não fornece o CPF completo.
 * Sem os dígitos do CPF na resposta (ex.: ReceitaWS), não liga nada: só o nome pode ser de um homônimo.
 */
export async function vincularSociosDaReceita(empresaId: string, qsa: SocioQSA[]) {
  const pf = qsa.filter(ehPessoaFisica);
  if (!pf.length) return 0;
  const candidatos = await db.socio.findMany({ select: { id: true, nome: true, cpf: true } });
  const ja = new Set((await db.empresaSocio.findMany({ where: { empresaId }, select: { socioId: true } })).map((v) => v.socioId));
  let novos = 0;
  for (const q of pf) {
    if (!meioCPF(q.documento)) continue;
    const s = candidatos.find((c) => normalizarNome(c.nome) === normalizarNome(q.nome) && confereComReceita(c.cpf, q.documento));
    if (!s || ja.has(s.id)) continue;
    await db.empresaSocio.create({
      data: { empresaId, socioId: s.id, qualificacao: q.qualificacao ?? null, dataEntrada: q.dataEntrada ? new Date(q.dataEntrada) : null },
    });
    ja.add(s.id);
    novos++;
  }
  return novos;
}

export interface ParticipacaoQSA { empresaId: string; razaoSocial: string; nome: string; qualificacao?: string }

/**
 * Procura o CPF no quadro societário (Receita) das empresas já cadastradas, pelos 6 dígitos do meio.
 * Grátis: usa só o que já está gravado. Devolve cada empresa em que aparece e o nome que a Receita mostra.
 */
export async function procurarCPFnosQSA(cpf: string): Promise<ParticipacaoQSA[]> {
  const meio = soDigitos(cpf).slice(3, 9);
  const empresas = await db.empresa.findMany({ select: { id: true, razaoSocial: true, dadosReceita: true } });
  const achados: ParticipacaoQSA[] = [];
  for (const e of empresas) {
    const qsa = ((e.dadosReceita as { qsa?: SocioQSA[] } | null)?.qsa ?? []).filter(ehPessoaFisica);
    for (const q of qsa) if (meioCPF(q.documento) === meio) achados.push({ empresaId: e.id, razaoSocial: e.razaoSocial, nome: q.nome, qualificacao: q.qualificacao });
  }
  return achados;
}
