import type { Saude } from "@/lib/saude";
import { Carregando } from "./Carregando";

const SELO = {
  ok: { rotulo: "OK", cls: "bg-teal-100 text-teal-800" },
  parcial: { rotulo: "Parcial", cls: "bg-amber-100 text-amber-800" },
  ruim: { rotulo: "Problema", cls: "bg-red-100 text-red-800" },
  sem: { rotulo: "Sem dados", cls: "bg-slate-200 text-slate-600" },
};
const selo = (i: Saude["itens"][number]) =>
  i.semDados ? SELO.sem : i.pontos === i.max ? SELO.ok : i.pontos > 0 ? SELO.parcial : SELO.ruim;

const cor = (f: Saude["faixa"]) => (f === "Saudável" ? "text-teal-700" : f === "Atenção" ? "text-amber-600" : "text-red-600");

/** `carregando`: nomes dos itens cuja consulta ainda não voltou (mostram "carregando" no lugar da nota). */
export function PainelSaude({ saude, completo = true, carregando = [] }: { saude: Saude; completo?: boolean; carregando?: string[] }) {
  const esperando = new Set(carregando);
  const dicas = [...(saude.alertas ?? []), ...saude.itens.filter((i) => i.dica && !esperando.has(i.nome)).map((i) => i.dica!)];
  return (
    <div className="card space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h2 className="font-semibold">Saúde da empresa</h2>
        <div className="text-right">
          <p className={`text-3xl font-bold ${cor(saude.faixa)}`}>{saude.score}<span className="text-base font-normal text-slate-500">/100 · {saude.faixa}</span></p>
          {esperando.size > 0 && <Carregando texto="nota parcial, carregando" />}
          <p className="text-xs text-slate-500">Saudável: 75 ou mais e tudo regular · Atenção: 50 ou mais, sem estar tudo regular · Crítica: abaixo de 50</p>
        </div>
      </div>
      {completo && (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {saude.itens.map((i) => (
            <li key={i.nome} className="rounded bg-slate-50 px-3 py-2">
              {esperando.has(i.nome) ? (
                <div className="flex items-center justify-between"><span>{i.nome}</span><Carregando /></div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className={`tag w-20 shrink-0 justify-center whitespace-nowrap text-center ${selo(i).cls}`}>{selo(i).rotulo}</span>
                      {i.nome}
                    </span>
                    <span className="whitespace-nowrap text-slate-500" title="pontos obtidos / pontos possíveis">{i.pontos} de {i.max} pts</span>
                  </div>
                  <p className="mt-0.5 pl-[5.5rem] text-xs text-slate-600">{i.motivo}</p>
                </>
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
