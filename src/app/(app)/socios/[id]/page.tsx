import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { dataBR, formatarCNPJ, formatarCPF } from "@/lib/documentos";
import { FormSocio } from "@/components/FormSocio";
import { BotaoCredito } from "@/components/BotaoCredito";
import { Pendencias } from "@/components/Pendencias";
import { BotaoConvite } from "@/components/BotaoConvite";
import { BotaoExcluir } from "@/components/BotaoExcluir";
import { desvincularEmpresa, excluirSocio, vincularEmpresa } from "@/app/actions/socios";
import type { ResultadoCredito } from "@/lib/consultas";
import { cpfEmAndamento } from "@/lib/consultas/andamento";
import { AcompanharConsultas } from "@/components/AcompanharConsultas";
import { Carregando } from "@/components/Carregando";

export default async function Socio({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigir(...EQUIPE);
  const { id } = await params;
  const s = await db.socio.findUnique({
    where: { id },
    include: {
      empresas: { include: { empresa: true } },
      consultas: { where: { tipo: "CPF_CREDITO" }, orderBy: { criadoEm: "desc" }, take: 10 },
    },
  });
  if (!s) notFound();
  const todasEmpresas = await db.empresa.findMany({ orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true } });
  const carregando = await cpfEmAndamento(s.id);
  const ultima = s.consultas.find((c) => c.sucesso)?.resposta as ResultadoCredito | undefined;
  const dados = JSON.parse(JSON.stringify({
    ...s,
    rendaMensal: s.rendaMensal?.toString() ?? null,
    dataNascimento: s.dataNascimento?.toISOString().slice(0, 10) ?? null,
    cpf: formatarCPF(s.cpf),
    empresas: undefined, consultas: undefined,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/socios" className="text-sm text-slate-500">← Sócios</Link>
          <h1 className="h1">{s.nome}</h1>
          <p className="text-sm text-slate-500">CPF {formatarCPF(s.cpf)}</p>
        </div>
        {sessao.perfil === "ADMIN" && <BotaoExcluir acao={excluirSocio.bind(null, s.id)} aviso={`Excluir ${s.nome}? O sócio sai de todas as empresas e o acesso dele ao portal é apagado. As empresas continuam. Não dá para desfazer.`} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-3 lg:col-span-1">
          <h2 className="font-semibold">Nome limpo</h2>
          <AcompanharConsultas url={`/api/socios/${s.id}/andamento`} itens={carregando} />
          {carregando.length > 0 ? <p className="text-sm">Situação: <Carregando texto="consultando o bureau" /></p> : (<>
          <p className="text-sm">
            Situação:{" "}
            {s.situacaoCredito === "LIMPO" ? <span className="tag bg-teal-100 text-teal-800">Limpo</span> : s.situacaoCredito === "RESTRICAO" ? <span className="tag bg-red-100 text-red-800">Com restrição</span> : <span className="tag bg-slate-100 text-slate-600">Não consultado</span>}
          </p>
          {s.scoreCredito != null && <p className="text-sm">Score: <strong>{s.scoreCredito}</strong>/1000</p>}
          {s.creditoAtualizadoEm && <p className="text-xs text-slate-500">Última consulta: {dataBR(s.creditoAtualizadoEm)}</p>}
          <Pendencias r={ultima} />
          </>)}
          {s.situacaoCredito === "RESTRICAO" && (
            <p className="rounded bg-amber-50 p-2 text-xs">Dica: negocie e quite as pendências antes de pedir crédito para a empresa. O banco olha o CPF dos sócios na análise.</p>
          )}
          <BotaoCredito socioId={s.id} emAndamento={carregando.length > 0} />
          {s.consentimentoEm && s.consentimentoConsulta ? (
            <p className="text-xs text-slate-500">
              Consentimento registrado em {s.consentimentoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              {s.consentimentoOrigem === "LINK" ? ` pelo próprio sócio, pelo link${s.consentimentoIp ? ` (IP ${s.consentimentoIp})` : ""}.` : " pela equipe (termo assinado arquivado)."}
            </p>
          ) : (
            <>
              <p className="text-xs text-slate-500">Sem autorização do sócio: a consulta usa a base legal de proteção do crédito (LGPD, art. 7º, X), registrada em cada consulta. Se quiser a autorização dele também:</p>
              <BotaoConvite socioId={s.id} telefone={s.telefone} nome={s.nome} />
            </>
          )}
        </div>
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Cadastro</h2>
          <FormSocio socio={dados} />
        </div>
      </div>

      <div className="card space-y-4">
        <h2 className="font-semibold">Empresas</h2>
        <table className="tabela">
          <thead><tr><th>Empresa</th><th>CNPJ</th><th>Qualificação</th><th>Part.</th><th></th></tr></thead>
          <tbody>
            {s.empresas.map((v) => (
              <tr key={v.id}>
                <td><Link className="text-teal-800 hover:underline" href={`/empresas/${v.empresaId}`}>{v.empresa.nomeFantasia || v.empresa.razaoSocial}</Link></td>
                <td>{formatarCNPJ(v.empresa.cnpj)}</td>
                <td>{v.qualificacao ?? "—"}</td>
                <td>{v.participacao ? `${v.participacao}%` : "—"}</td>
                <td><form action={desvincularEmpresa.bind(null, s.id, v.empresaId)}><button className="text-xs text-red-600">remover</button></form></td>
              </tr>
            ))}
            {!s.empresas.length && <tr><td colSpan={5} className="text-slate-500">Nenhuma empresa vinculada.</td></tr>}
          </tbody>
        </table>
        <form action={vincularEmpresa.bind(null, s.id)} className="grid gap-2 sm:grid-cols-4 sm:items-end">
          <div className="sm:col-span-2">
            <label className="label">Vincular empresa</label>
            <select name="empresaId" className="input" required defaultValue="">
              <option value="" disabled>Selecione...</option>
              {todasEmpresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia || e.razaoSocial} ({formatarCNPJ(e.cnpj)})</option>)}
            </select>
          </div>
          <div><label className="label">Qualificação</label><input name="qualificacao" className="input" placeholder="Sócio-Administrador" /></div>
          <div className="flex gap-2"><div className="flex-1"><label className="label">Part. %</label><input name="participacao" className="input" /></div><button className="btn">Vincular</button></div>
        </form>
        <p className="text-xs text-slate-500">Não achou? <Link href="/empresas" className="underline">Cadastre a empresa pelo CNPJ</Link>.</p>
      </div>
    </div>
  );
}
