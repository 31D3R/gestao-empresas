import type { DividaAtiva } from "./consultas/tipos";

/** Nomes legíveis para os campos mais comuns de um débito; os demais aparecem com o nome original. */
const ROTULOS: Record<string, string> = {
  numero_inscricao: "Inscrição", inscricao: "Inscrição", numero: "Número", situacao: "Situação", situacao_inscricao: "Situação",
  valor: "Valor", valor_consolidado: "Valor", data_inscricao: "Inscrita em", receita_principal: "Receita", tipo_devedor: "Devedor",
};

/** Um débito da lista de devedores em uma linha ("Inscrição 80 2 23 000 · Valor R$ 1.234,56 · ..."). */
export function resumoDebito(d: Record<string, unknown>): string {
  return Object.entries(d)
    .filter(([k, v]) => v != null && v !== "" && typeof v !== "object" && !k.startsWith("normalizado_"))
    .map(([k, v]) => `${ROTULOS[k] ?? k.replace(/_/g, " ")}: ${v}`)
    .join(" · ");
}

export const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Lê a resposta guardada da consulta (JSON) com segurança. */
export function lerDivida(v: unknown): DividaAtiva | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Partial<DividaAtiva>;
  return { consta: !!d.consta, total: Number(d.total ?? 0), tributario: Number(d.tributario ?? 0), naoTributario: Number(d.naoTributario ?? 0), naturezas: Array.isArray(d.naturezas) ? d.naturezas : [], bruto: d.bruto };
}
