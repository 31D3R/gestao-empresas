import Link from "next/link";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { dataBR, formatarCNPJ } from "@/lib/documentos";
import { FormCNPJ } from "@/components/FormCNPJ";
import { todosEmAndamento } from "@/lib/consultas/andamento";
import { AcompanharConsultas } from "@/components/AcompanharConsultas";
import { Carregando } from "@/components/Carregando";

// Ao cadastrar, as consultas (certidões e crédito) rodam logo depois da resposta e podem levar 1 a 2 minutos
export const maxDuration = 300;

export default async function Empresas() {
  await exigir(...EQUIPE);
  const empresas = await db.empresa.findMany({ where: { vinculada: true }, orderBy: { razaoSocial: "asc" }, include: { _count: { select: { socios: true } } } });
  const andamento = await todosEmAndamento();
  const naReceita = new Set(andamento.filter((a) => a.item === "RECEITA").map((a) => a.empresaId));
  const consultando = new Set(andamento.map((a) => a.empresaId));
  return (
    <div className="space-y-6">
      <AcompanharConsultas url="/api/andamento" itens={andamento.map((a) => `${a.empresaId}|${a.item}`)} />
      <h1 className="h1">Empresas</h1>
      <div className="card">
        <h2 className="mb-3 font-semibold">Nova empresa</h2>
        <FormCNPJ vincular />
        <p className="mt-2 text-xs text-slate-500">Buscamos os dados na Receita (razão social, situação, CNAEs, endereço e quadro societário) e a empresa já entra nesta lista. Para só consultar um CNPJ, sem cadastrar, use a aba <Link href="/consultas" className="underline">Consultas e custos</Link>.</p>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="tabela">
          <thead><tr><th>Razão social</th><th>CNPJ</th><th>Situação</th><th>Regime</th><th>Sócios</th><th>Consultas</th></tr></thead>
          <tbody>
            {empresas.map((e) => (
              <tr key={e.id} className="hover:bg-slate-50">
                <td><Link className="font-medium text-teal-800 hover:underline" href={`/empresas/${e.id}`}>{e.nomeFantasia || e.razaoSocial}</Link><div className="text-xs text-slate-500">{e.razaoSocial}</div></td>
                <td className="whitespace-nowrap">{formatarCNPJ(e.cnpj)}</td>
                <td>{naReceita.has(e.id) ? <Carregando /> : <span className={`tag ${e.situacaoCadastral === "ATIVA" ? "bg-teal-100 text-teal-800" : "bg-red-100 text-red-800"}`}>{e.situacaoCadastral ?? "—"}</span>}</td>
                <td>{e.regimeTributario ?? "—"}</td>
                <td>{naReceita.has(e.id) ? <Carregando /> : e._count.socios}</td>
                <td>{consultando.has(e.id) ? <Carregando /> : <span className="text-xs text-slate-500">{e.receitaAtualizadaEm ? `atualizada ${dataBR(e.receitaAtualizadaEm)}` : "—"}</span>}</td>
              </tr>
            ))}
            {!empresas.length && <tr><td colSpan={6} className="py-8 text-center text-slate-500">Nenhuma empresa vinculada. Consulte um CNPJ acima ou vincule um já consultado na aba Consultas e custos.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
