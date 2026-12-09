import type { DividaAtiva as Dados } from "@/lib/consultas/tipos";
import { dataHoraBR } from "@/lib/documentos";
import { resumoDebito, reais } from "@/lib/divida";
import { Carregando } from "./Carregando";

/** Quadro da dívida ativa da União (lista de devedores da PGFN) na página da empresa. */
export function DividaAtiva({ dados, em, carregando, falha, ligada }: {
  dados: Dados | null; em: Date | null; carregando: boolean; falha?: { erro: string; em: Date }; ligada: boolean;
}) {
  return (
    <div className="card space-y-2">
      <h2 className="font-semibold">Dívida ativa da União (PGFN)</h2>
      {carregando ? <Carregando texto="consultando a lista de devedores da PGFN" /> : (<>
        {falha && (!em || falha.em > em) && (
          <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            <p className="font-medium">Erro exato da tentativa de {dataHoraBR(falha.em)}:</p>
            <p className="break-words">{falha.erro}</p>
          </div>
        )}
        {!dados ? (
          <p className="text-sm text-slate-600">{ligada ? "Ainda não consultada. Roda junto com \"Atualizar consultas\"." : "Consulta não ligada (falta a chave do fornecedor)."}</p>
        ) : !dados.consta ? (
          <p className="text-sm"><span className="tag bg-teal-100 text-teal-800">Nada consta</span> <span className="text-slate-600">O CNPJ não está na lista de devedores da União.</span></p>
        ) : (
          <div className="space-y-2 text-sm">
            <p><span className="tag bg-red-100 text-red-800">Consta dívida ativa</span> Total: <strong>{reais(dados.total)}</strong></p>
            <p className="text-xs text-slate-600">Tributária: {reais(dados.tributario)} · Não tributária: {reais(dados.naoTributario)}</p>
            <ul className="space-y-1">
              {dados.naturezas.map((n, i) => (
                <li key={i} className="rounded bg-red-50 p-2">
                  <p className="font-medium">{n.descricao} · {reais(n.total)}</p>
                  {n.debitos.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-xs text-slate-700">{n.debitos.map((d, j) => <li key={j}>{resumoDebito(d)}</li>)}</ul>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-600">O que fazer: o contador pode parcelar ou negociar pelo portal Regularize da PGFN (regularize.pgfn.gov.br). Enquanto houver dívida ativa, a certidão federal não sai negativa.</p>
          </div>
        )}
        {em && <p className="text-xs text-slate-500">Última consulta: {dataHoraBR(em)}</p>}
      </>)}
    </div>
  );
}
