import { db } from "@/lib/db";

/** Itens que a tela acompanha com "carregando". */
export type ItemAndamento = "RECEITA" | "CREDITO" | "FEDERAL" | "FGTS" | "TRABALHISTA" | "ESTADUAL" | "MUNICIPAL" | `CPF:${string}`;

/** Item do CPF de um sócio (a coluna "Nome limpo" mostra carregando nessa linha). */
export const itemCPF = (socioId: string): ItemAndamento => `CPF:${socioId}`;

// Passou disso, a função provavelmente caiu (limite da Vercel é 5 min): a tela para de esperar
const VALIDADE_MS = 6 * 60 * 1000;
const recente = () => new Date(Date.now() - VALIDADE_MS);

export async function marcar(empresaId: string, itens: ItemAndamento[]) {
  if (!itens.length) return;
  // Reinicia o relógio de quem já estava marcado (nova rodada)
  await db.consultaAndamento.deleteMany({ where: { empresaId, item: { in: itens } } });
  await db.consultaAndamento.createMany({ data: itens.map((item) => ({ empresaId, item })), skipDuplicates: true });
}

/**
 * Reserva a empresa para uma rodada nova, de forma atômica: a linha RECEITA é única por empresa,
 * então só um pedido consegue criá-la. Quem não consegue sabe que já tem rodada em andamento.
 */
export async function reservar(empresaId: string): Promise<boolean> {
  // Linha velha (função que caiu) não segura a empresa
  await db.consultaAndamento.deleteMany({ where: { empresaId, item: "RECEITA", iniciadoEm: { lte: recente() } } });
  const { count } = await db.consultaAndamento.createMany({ data: [{ empresaId, item: "RECEITA" }], skipDuplicates: true });
  return count === 1;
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

/** Todos os itens esperando resposta, de todas as empresas (listas de empresas e de sócios). */
export async function todosEmAndamento(): Promise<{ empresaId: string; item: ItemAndamento }[]> {
  const l = await db.consultaAndamento.findMany({ where: { iniciadoEm: { gt: recente() } }, select: { empresaId: true, item: true } });
  return l.map((x) => ({ empresaId: x.empresaId, item: x.item as ItemAndamento }));
}

/** O CPF deste sócio está sendo consultado agora (por qualquer empresa)? Devolve a lista para a tela comparar. */
export async function cpfEmAndamento(socioId: string): Promise<string[]> {
  const n = await db.consultaAndamento.count({ where: { item: itemCPF(socioId), iniciadoEm: { gt: recente() } } });
  return n ? [itemCPF(socioId)] : [];
}
