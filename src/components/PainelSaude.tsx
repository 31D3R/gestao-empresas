import type { Saude } from "@/lib/saude";
import { Carregando } from "./Carregando";

const cor = (f: Saude["faixa"]) => (f === "Saudável" ? "text-teal-700" : f === "Atenção" ? "text-amber-600" : "text-red-600");

/** `carregando`: nomes dos itens cuja consulta ainda não voltou (mostram "carregando" no lugar da nota). */
export function PainelSaude({ saude, completo = true, carregando = [] }: { saude: Saude; completo?: boolean; carregando?: string[] }) {
  const esperando = new Set(carregando);
  const dicas = saude.itens.filter((i) => i.dica && !esperando.has(i.nome)).map((i) => i.dica!);
  return (
    <div className="card space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-semibold">Saúde da empresa</h2>
        <div className="text-right">
          <p className={`text-3xl font-bold ${cor(saude.faixa)}`}>{saude.score}<span className="text-base font-normal text-slate-500">/100 · {saude.faixa}</span></p>
          {esperando.size > 0 && <Carregando texto="nota parcial, carregando" />}
        </div>
      </div>
      {completo && (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {saude.itens.map((i) => (
            <li key={i.nome} className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5">
              {esperando.has(i.nome) ? (
                <><span>{i.nome}</span><Carregando /></>
              ) : (
                <><span>{i.pontos === i.max ? "✅" : i.pontos > 0 ? "🟡" : "🔴"} {i.nome}</span><span className="text-slate-500">{i.pontos}/{i.max}</span></>
              )}
            </li>
          ))}
        </ul>
      )}
      {dicas.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-medium">O que fazer agora</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">{dicas.map((d) => <li key={d}>{d}</li>)}</ol>
        </div>
      )}
    </div>
  );
}
