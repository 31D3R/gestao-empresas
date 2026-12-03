import { db } from "@/lib/db";
import { TIPOS_CERTIDAO, exigeGovBr } from "@/lib/certidoes";
import { atualizarReceita, consultarCreditoEmpresa, emitirCertidoes, type Passo } from "@/lib/consultas/servico";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Rotina diária (Vercel Cron):
 *  - Receita (grátis): atualiza empresas sem consulta há mais de 30 dias.
 *  - Certidões (pago): renova as que estão faltando, vencidas ou vencendo em 15 dias.
 *  - Crédito (pago): só se CONSULTA_CREDITO_AUTOMATICA="sim"; respeita o cache de CACHE_CREDITO_DIAS.
 * As partes pagas exigem o cabeçalho que a Vercel envia quando CRON_SECRET está configurado,
 * para ninguém de fora disparar gasto chamando esta URL.
 */
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  const autorizado = !!segredo && req.headers.get("authorization") === `Bearer ${segredo}`;
  const limite = Number(process.env.CRON_EMPRESAS_POR_DIA ?? 5);
  const mes = new Date(Date.now() - 30 * 864e5);

  const resumo: Record<string, Passo[]> = {};
  const add = (id: string, p: Passo | Passo[]) => (resumo[id] = [...(resumo[id] ?? []), ...([] as Passo[]).concat(p)]);

  const receita = await db.empresa.findMany({
    where: { OR: [{ receitaAtualizadaEm: null }, { receitaAtualizadaEm: { lt: mes } }] },
    orderBy: { receitaAtualizadaEm: { sort: "asc", nulls: "first" } }, take: 20, select: { id: true },
  });
  for (const e of receita) add(e.id, await atualizarReceita(e.id, null));

  if (autorizado) {
    // Empresas sem certidão válida para os próximos 15 dias, as mais urgentes primeiro
    const em15 = new Date(Date.now() + 15 * 864e5);
    const todas = await db.empresa.findMany({ select: { id: true, uf: true, certidoes: { select: { tipo: true, validade: true, situacao: true, emitidaEm: true } } } });
    const precisam = todas.filter((e) => {
      // Certidão de emissão manual obrigatória (estadual de MG) não ocupa vaga do robô
      const automaticas = TIPOS_CERTIDAO.map((t) => t.tipo).filter((t) => !exigeGovBr(t, e.uf));
      const ult = new Map<string, (typeof e.certidoes)[number]>();
      for (const c of [...e.certidoes].sort((a, b) => b.emitidaEm.getTime() - a.emitidaEm.getTime())) if (!ult.has(c.tipo) && automaticas.includes(c.tipo)) ult.set(c.tipo, c);
      return ult.size < automaticas.length || [...ult.values()].some((c) => c.situacao === "POSITIVA" || c.situacao === "ERRO" || (c.validade && c.validade < em15));
    }).slice(0, limite);
    for (const e of precisam) add(e.id, await emitirCertidoes(e.id, null));

    if (process.env.CONSULTA_CREDITO_AUTOMATICA === "sim") {
      // Só o CNPJ: o CPF de cada sócio é consultado na página do sócio
      const empresas = await db.empresa.findMany({ take: limite, orderBy: { creditoAtualizadoEm: { sort: "asc", nulls: "first" } }, select: { id: true } });
      for (const e of empresas) add(e.id, await consultarCreditoEmpresa(e.id, null));
    }
  }
  // Só números na resposta: a URL é pública e o detalhe (nomes, pendências) fica na tela de Consultas
  const passos = Object.values(resumo).flat();
  return Response.json({ pagasLiberadas: autorizado, empresas: Object.keys(resumo).length, passos: passos.length, falhas: passos.filter((p) => !p.ok).length, custo: passos.reduce((s, p) => s + p.custo, 0) });
}
