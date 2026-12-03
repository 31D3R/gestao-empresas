import { brl, dataBR } from "@/lib/documentos";
import type { ResultadoCredito } from "@/lib/consultas";

const ROTULO: Record<string, string> = {
  NEGATIVACAO: "Negativação", PEFIN: "Negativação", PROTESTO: "Protesto", ACAO_JUDICIAL: "Ação judicial", FALENCIA: "Falência/recuperação", CHEQUE: "Cheque sem fundo",
};

/** Resultado da última consulta de crédito (CPF ou CNPJ). */
export function Pendencias({ r }: { r?: ResultadoCredito | null }) {
  if (!r) return null;
  return (
    <div className="space-y-1 text-sm">
      {r.faixa && <p className="text-xs text-slate-500">Faixa do score: {r.faixa}</p>}
      {r.valorTotal ? <p>Total em pendências: <strong>{brl(r.valorTotal)}</strong></p> : null}
      {r.pendencias?.length ? (
        <ul className="space-y-1">
          {r.pendencias.map((p, i) => (
            <li key={i} className={`rounded p-2 ${p.tipo === "ACAO_JUDICIAL" ? "bg-slate-50" : "bg-red-50"}`}>
              {ROTULO[p.tipo] ?? p.tipo}{p.credor ? ` · ${p.credor}` : ""}{p.valor ? ` · ${brl(p.valor)}` : ""}{p.data ? ` · ${dataBR(p.data)}` : ""}
              {p.detalhe && <span className="block text-xs text-slate-500">{p.detalhe}</span>}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-slate-500">Nenhuma negativação, protesto ou cheque sem fundo encontrado.</p>}
    </div>
  );
}
