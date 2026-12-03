import { db } from "@/lib/db";

/** Itens que a tela acompanha com "carregando". */
export type ItemAndamento = "RECEITA" | "CREDITO" | "FEDERAL" | "FGTS" | "TRABALHISTA" | "ESTADUAL" | "MUNICIPAL";

// Passou disso, a função provavelmente caiu (limite da Vercel é 5 min): a tela para de esperar
const VALIDADE_MS = 6 * 60 * 1000;
const recente = () => new Date(Date.now() - VALIDADE_MS);

export async function marcar(empresaId: string, itens: ItemAndamento[]) {
  if (!itens.length) return;
  // Reinicia o relógio de quem já estava marcado (nova rodada)
  await db.consultaAndamento.deleteMany({ where: { empresaId, item: { in: itens } } });
  await db.consultaAndamento.createMany({ data: itens.map((item) => ({ empresaId, item })), skipDuplicates: true });
}

export async function concluir(empresaId: string, item: ItemAndamento) {
  await db.consultaAndamento.deleteMany({ where: { empresaId, item } });
}

export async function limpar(empresaId: string) {
  await db.consultaAndamento.deleteMany({ where: { empresaId } });
}

export async function emAndamento(empresaId: string): Promise<ItemAndamento[]> {
  const l = await db.consultaAndamento.findMany({ where: { empresaId, iniciadoEm: { gt: recente() } }, select: { item: true } });
  return l.map((x) => x.item as ItemAndamento);
}
