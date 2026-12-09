import Link from "next/link";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { brl, dataHoraBR, formatarCNPJ } from "@/lib/documentos";
import { FormCNPJ } from "@/components/FormCNPJ";
import { Carregando } from "@/components/Carregando";
import { vincularEmpresa } from "@/app/actions/empresas";

// A consulta de um CNPJ novo roda as certidões e o crédito em segundo plano logo depois da resposta
export const maxDuration = 300;
import { todosEmAndamento } from "@/lib/consultas/andamento";
import { AcompanharConsultas } from "@/components/AcompanharConsultas";

export default async function Consultas() {
  await exigir(...EQUIPE);
  const [lista, porTipo, andamento, empresas] = await Promise.all([
    db.consulta.findMany({ orderBy: { criadoEm: "desc" }, take: 100, include: { empresa: { select: { razaoSocial: true } }, socio: { select: { nome: true } }, usuario: { select: { nome: true } } } }),
    db.consulta.groupBy({ by: ["tipo"], _sum: { custo: true }, _count: true }),
    todosEmAndamento(),
    // Todo CNPJ consultado, vinculado ou não, com a data da consulta mais recente
    db.empresa.findMany({
      select: { id: true, cnpj: true, razaoSocial: true, nomeFantasia: true, situacaoCadastral: true, vinculada: true, consultas: { orderBy: { criadoEm: "desc" }, take: 1, select: { criadoEm: true } } },
    }),
  ]);
  const consultando = new Set(andamento.map((a) => a.empresaId));
  const ultimaEm = (e: (typeof empresas)[number]) => e.consultas[0]?.criadoEm.getTime() ?? 0;
  empresas.sort((a, b) => ultimaEm(b) - ultimaEm(a));
  return (
    <div className="space-y-6">
      {/* Enquanto alguma consulta estiver rodando, a lista se atualiza sozinha */}
      <AcompanharConsultas url="/api/andamento" itens={andamento.map((a) => `${a.empresaId}|${a.item}`)} />
      <h1 className="h1">Consultas e custos</h1>
      {andamento.length > 0 && <p className="text-sm text-slate-600">{andamento.length} consulta(s) em andamento. Esta lista se atualiza sozinha quando terminarem.</p>}
      <div className="card">
        <h2 className="mb-3 font-semibold">Consultar CNPJ</h2>
        <FormCNPJ vincular={false} />
        <p className="mt-2 text-xs text-slate-500">Consulta a Receita, as certidões e o crédito do CNPJ, sem cadastrar na aba Empresas. Para levar para lá, clique em &quot;Vincular&quot; na lista abaixo.</p>
      </div>
      <div className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-semibold">CNPJs consultados</h2>
        <p className="px-4 pb-2 text-xs text-slate-500">Todos os CNPJs já consultados. Só os vinculados aparecem na aba Empresas, no painel e nos relatórios.</p>
        <table className="tabela">
          <thead><tr><th>Empresa</th><th>CNPJ</th><th>Situação</th><th>Última consulta</th><th>Aba Empresas</th></tr></thead>
          <tbody>
            {empresas.map((e) => (
              <tr key={e.id}>
                <td><Link className="font-medium text-teal-800 hover:underline" href={`/consultas/${e.id}`}>{e.nomeFantasia || e.razaoSocial}</Link></td>
                <td className="whitespace-nowrap">{formatarCNPJ(e.cnpj)}</td>
                <td><span className={`tag ${e.situacaoCadastral === "ATIVA" ? "bg-teal-100 text-teal-800" : "bg-red-100 text-red-800"}`}>{e.situacaoCadastral ?? "—"}</span></td>
                <td className="whitespace-nowrap">{consultando.has(e.id) ? <Carregando /> : e.consultas[0] ? dataHoraBR(e.consultas[0].criadoEm) : "—"}</td>
                <td>
                  {e.vinculada
                    ? <span className="tag bg-teal-100 text-teal-800">Vinculada</span>
                    : <form action={vincularEmpresa.bind(null, e.id)}><button className="btn py-1 text-xs">Vincular</button></form>}
                </td>
              </tr>
            ))}
            {!empresas.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">Nenhum CNPJ consultado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 className="font-semibold">Custos por tipo</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {porTipo.map((t) => (
          <div key={t.tipo} className="card"><p className="text-xs text-slate-500">{t.tipo}</p><p className="text-xl font-semibold">{t._count} · {brl(t._sum.custo)}</p></div>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Data</th><th>Tipo</th><th>Alvo</th><th>Provedor</th><th>Resultado</th><th>Custo</th><th>Por</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td className="whitespace-nowrap">{dataHoraBR(c.criadoEm)}</td>
                <td>{c.tipo}</td>
                <td>{c.empresa?.razaoSocial ?? c.socio?.nome ?? c.documento}</td>
                <td>{c.provedor}</td>
                <td>{c.sucesso ? "ok" : <span className="text-red-600">{c.erro}</span>}</td>
                <td>{brl(c.custo)}</td>
                <td>{c.usuario?.nome ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
