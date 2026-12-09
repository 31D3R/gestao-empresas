import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { exigir, EQUIPE } from "@/lib/auth";
import { brl, dataBR, dataHoraBR, formatarCNPJ, formatarCPF } from "@/lib/documentos";
import { vincularSocio, desvincularSocio, excluirEmpresa, vincularEmpresa, desvincularEmpresa } from "@/app/actions/empresas";
import { BotaoExcluir } from "@/components/BotaoExcluir";
import { FormEmpresa } from "@/components/FormEmpresa";
import { Certidoes } from "@/components/Certidoes";
import { PainelSaude } from "@/components/PainelSaude";
import { saudeEmpresa } from "@/lib/saude";
import { statusProvedores, type ResultadoCredito, type SocioQSA } from "@/lib/consultas";
import { BotaoConsultas } from "@/components/BotaoConsultas";
import { AcompanharConsultas } from "@/components/AcompanharConsultas";
import { Carregando } from "@/components/Carregando";
import { BaixarRelatorio, RelatorioPronto } from "@/components/RelatorioPDF";
import { emAndamento } from "@/lib/consultas/andamento";
import { Pendencias } from "@/components/Pendencias";
import { DividaAtiva } from "@/components/DividaAtiva";
import { lerDivida } from "@/lib/divida";
import { QuadroReceita } from "@/components/QuadroReceita";
import { confereComReceita, ehPessoaFisica, meioCPF, normalizarNome } from "@/lib/qsa";

/**
 * Tela completa da empresa (Receita, crédito, dívida ativa, certidões, sócios, relatório).
 * Abre em /empresas/[id] (só vinculadas) e em /consultas/[id] (qualquer CNPJ consultado).
 */
export async function PaginaEmpresa({ id, origem }: { id: string; origem: "empresas" | "consultas" }) {
  const sessao = await exigir(...EQUIPE);
  const e = await db.empresa.findUnique({
    where: { id },
    include: { socios: { include: { socio: true } }, consultas: { orderBy: { criadoEm: "desc" }, take: 10 }, certidoes: true },
  });
  if (!e) notFound();
  if (origem === "empresas" && !e.vinculada) redirect(`/consultas/${e.id}`);
  const saude = await saudeEmpresa(e.id);
  const todosSocios = await db.socio.findMany({ orderBy: { nome: "asc" }, select: { id: true, nome: true, cpf: true } });
  const qsa = ((e.dadosReceita as { qsa?: SocioQSA[] } | null)?.qsa ?? []) as SocioQSA[];
  const cnaes = (e.cnaesSecundarios as { codigo: string; descricao: string }[] | null) ?? [];
  const carregando = await emAndamento(e.id);
  const naReceita = carregando.includes("RECEITA");
  // Enquanto a Receita não volta, cada campo dela mostra "carregando" no lugar do valor
  const r = (v: React.ReactNode) => (naReceita ? <Carregando /> : v);
  const saudeCarregando = [
    naReceita && "CNPJ ativo na Receita",
    carregando.some((i) => ["FEDERAL", "FGTS", "TRABALHISTA", "ESTADUAL", "MUNICIPAL"].includes(i)) && "Certidões negativas em dia",
    carregando.includes("CREDITO") && "CNPJ sem negativação ou protesto",
  ].filter((x): x is string => !!x);
  // Última tentativa de cada item: se falhou depois do último sucesso, mostra o motivo no quadro
  const tentativas = await db.consulta.findMany({
    where: { empresaId: e.id, tipo: { in: ["CNPJ_CREDITO", "DIVIDA_ATIVA_UNIAO", "CERTIDAO_FEDERAL", "CERTIDAO_FGTS", "CERTIDAO_TRABALHISTA", "CERTIDAO_ESTADUAL", "CERTIDAO_MUNICIPAL"] } },
    orderBy: { criadoEm: "desc" }, take: 60, select: { tipo: true, sucesso: true, erro: true, criadoEm: true },
  });
  const falhas: Record<string, { erro: string; em: Date }> = {};
  for (const t of tentativas) {
    const chave = t.tipo === "CNPJ_CREDITO" ? "CREDITO" : t.tipo === "DIVIDA_ATIVA_UNIAO" ? "DIVIDA" : t.tipo.replace("CERTIDAO_", "");
    if (chave in falhas || tentativas.find((x) => x.tipo === t.tipo) !== t) continue;
    if (!t.sucesso) falhas[chave] = { erro: t.erro ?? "sem resposta do órgão", em: t.criadoEm };
  }
  const ultCredito = await db.consulta.findFirst({ where: { empresaId: e.id, tipo: "CNPJ_CREDITO", sucesso: true }, orderBy: { criadoEm: "desc" } });
  const ultDivida = await db.consulta.findFirst({ where: { empresaId: e.id, tipo: "DIVIDA_ATIVA_UNIAO", sucesso: true }, orderBy: { criadoEm: "desc" } });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {origem === "empresas" ? <Link href="/empresas" className="text-sm text-slate-500">← Empresas</Link> : <Link href="/consultas" className="text-sm text-slate-500">← Consultas e custos</Link>}
          <h1 className="h1">{e.nomeFantasia || e.razaoSocial}</h1>
          <p className="text-sm text-slate-500">{e.razaoSocial} · {formatarCNPJ(e.cnpj)}</p>
        </div>
        <div className="flex gap-2">{e.vinculada && <><Link href={`/empresas/${e.id}/financeiro`} className="btn">Financeiro</Link><Link href={`/empresas/${e.id}/presenca`} className="btn">Site e Instagram</Link></>}{e.vinculada && origem === "consultas" && <Link href={`/empresas/${e.id}`} className="btn">Abrir na aba Empresas</Link>}{e.vinculada && <form action={desvincularEmpresa.bind(null, e.id)}><button className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" title="Sai da aba Empresas e volta para a lista de CNPJs consultados. Nada é apagado.">Desvincular</button></form>}{sessao.perfil === "ADMIN" && <BotaoExcluir acao={excluirEmpresa.bind(null, e.id)} aviso={`Excluir ${e.razaoSocial}? Todo o financeiro, as certidões e os vínculos com sócios desta empresa serão apagados. Os cadastros dos sócios continuam. Não dá para desfazer.`} />}</div>
      </div>

      {!e.vinculada && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-amber-300 bg-amber-50">
          <div>
            <p className="font-semibold text-amber-900">CNPJ só consultado: ainda não está na aba Empresas.</p>
            <p className="text-xs text-amber-900">Os resultados ficam guardados na aba Consultas e custos. Vincule para acompanhar esta empresa na aba Empresas, no painel e nos relatórios.</p>
          </div>
          <form action={vincularEmpresa.bind(null, e.id)}><button className="btn">Vincular à aba Empresas</button></form>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-2 text-sm lg:col-span-1">
          <h2 className="font-semibold">Receita Federal</h2>
          <p>Situação: {r(<span className={`tag ${e.situacaoCadastral === "ATIVA" ? "bg-teal-100 text-teal-800" : "bg-red-100 text-red-800"}`}>{e.situacaoCadastral ?? "—"}</span>)}</p>
          <p>Abertura: {r(dataBR(e.dataAbertura))}</p>
          <p>Natureza: {r(e.naturezaJuridica ?? "—")}</p>
          <p>Porte: {r(e.porte ?? "—")}</p>
          <p>Capital social: {r(e.capitalSocial ? brl(e.capitalSocial) : "—")}</p>
          <p>CNAE principal: {r(e.cnaePrincipal ?? "—")}</p>
          {naReceita ? <p>CNAEs secundários: <Carregando /></p> : cnaes.length > 0 && (
            <details><summary className="cursor-pointer">CNAEs secundários ({cnaes.length})</summary>
              <ul className="mt-1 list-disc pl-5 text-xs">{cnaes.map((c) => <li key={c.codigo}>{c.codigo} - {c.descricao}</li>)}</ul>
            </details>
          )}
          <p>Endereço: {r([e.logradouro, e.numero, e.complemento, e.bairro, e.municipio, e.uf].filter(Boolean).join(", ") || "—")}</p>
          <p className="text-xs text-slate-500">Atualizado em {r(dataBR(e.receitaAtualizadaEm))}</p>
        </div>
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Dados complementares</h2>
          <FormEmpresa empresa={JSON.parse(JSON.stringify({ ...e, capitalSocial: e.capitalSocial?.toString() ?? null }))} />
        </div>
      </div>

      <AcompanharConsultas url={`/api/empresas/${e.id}/andamento`} itens={carregando} />
      <BotaoConsultas empresaId={e.id} provedores={statusProvedores()} emAndamento={carregando.length > 0} />
      <RelatorioPronto empresaId={e.id} emAndamento={carregando.length > 0} />

      <PainelSaude saude={saude} carregando={saudeCarregando} />

      <div className="card space-y-2">
        <h2 className="font-semibold">Crédito do CNPJ</h2>
        {carregando.includes("CREDITO") ? <Carregando texto="consultando o bureau" /> : (<>
        {falhas.CREDITO && (!e.creditoAtualizadoEm || falhas.CREDITO.em > e.creditoAtualizadoEm) && <p className="text-xs text-amber-800">Tentativa de {dataHoraBR(falhas.CREDITO.em)} não deu certo: {falhas.CREDITO.erro}</p>}
        <p className="text-sm">Situação: <SituacaoCredito s={e.situacaoCredito} />{e.scoreCredito != null && <> · Score <strong>{e.scoreCredito}</strong>/1000</>}</p>
        {e.creditoAtualizadoEm && <p className="text-xs text-slate-500">Última consulta: {dataBR(e.creditoAtualizadoEm)}</p>}
        <Pendencias r={ultCredito?.resposta as ResultadoCredito | undefined} />
        </>)}
      </div>

      <DividaAtiva dados={lerDivida(ultDivida?.resposta)} em={e.dividaAtivaEm} carregando={carregando.includes("DIVIDA")} falha={falhas.DIVIDA} ligada={!!statusProvedores().certidoes} />

      <Certidoes empresaId={e.id} cnpj={e.cnpj} uf={e.uf} municipio={e.municipio} certidoes={e.certidoes} carregando={carregando} falhas={falhas} automatico={!!statusProvedores().certidoes} />

      <div className="card space-y-4">
        <h2 className="font-semibold">Sócios</h2>
        <table className="tabela">
          <thead><tr><th>Nome</th><th>CPF</th><th>Qualificação</th><th>Part.</th><th>Nome limpo</th><th></th></tr></thead>
          <tbody>
            {e.socios.map(({ socio, qualificacao, participacao }) => (
              <tr key={socio.id}>
                <td><Link className="text-teal-800 hover:underline" href={`/socios/${socio.id}`}>{socio.nome}</Link></td>
                <td>{formatarCPF(socio.cpf)}</td>
                <td>{qualificacao ?? "—"}</td>
                <td>{participacao ? `${participacao}%` : "—"}</td>
                <td><SituacaoCredito s={socio.situacaoCredito} /></td>
                <td><form action={desvincularSocio.bind(null, e.id, socio.id)}><button className="text-xs text-red-600">remover</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
        <form action={vincularSocio.bind(null, e.id)} className="grid gap-2 sm:grid-cols-4 sm:items-end">
          <div className="sm:col-span-2">
            <label className="label">Vincular sócio</label>
            <select name="socioId" className="input" required defaultValue="">
              <option value="" disabled>Selecione...</option>
              {todosSocios.map((s) => <option key={s.id} value={s.id}>{s.nome} ({formatarCPF(s.cpf)})</option>)}
            </select>
          </div>
          <div><label className="label">Qualificação</label><input name="qualificacao" className="input" placeholder="Sócio-Administrador" /></div>
          <div className="flex gap-2"><div className="flex-1"><label className="label">Part. %</label><input name="participacao" className="input" /></div><button className="btn">Vincular</button></div>
        </form>
        <p className="text-xs text-slate-500">Não achou? <Link href="/socios/novo" className="underline">Cadastre o sócio</Link>.</p>
        <QuadroReceita empresaId={e.id} linhas={qsa.map((q, i) => ({
          indice: i, nome: q.nome, qualificacao: q.qualificacao, cpfMascarado: meioCPF(q.documento) ? `***.${meioCPF(q.documento)!.slice(0, 3)}.${meioCPF(q.documento)!.slice(3)}-**` : undefined,
          pf: ehPessoaFisica(q),
          vinculado: e.socios.some(({ socio }) => normalizarNome(socio.nome) === normalizarNome(q.nome) && confereComReceita(socio.cpf, q.documento)),
        }))} />
      </div>

      <div className="card">
        <h2 className="mb-2 font-semibold">Histórico de consultas</h2>
        <ul className="text-sm">{e.consultas.map((c) => <li key={c.id}>{dataBR(c.criadoEm)} · {c.tipo} · {c.provedor} · {c.sucesso ? "ok" : `erro: ${c.erro}`} · {brl(c.custo)}</li>)}</ul>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Relatório em PDF</h2>
          <p className="text-xs text-slate-500">
            Saúde da empresa e tudo o que foi consultado (Receita, crédito, certidões e sócios), montado na hora com os dados mais recentes{e.consultas[0] ? ` (última consulta em ${dataHoraBR(e.consultas[0].criadoEm)})` : ""}. CPFs saem mascarados.
          </p>
        </div>
        {carregando.length > 0
          ? <span className="text-xs text-slate-500">Aguarde as consultas terminarem para baixar com o resultado novo.</span>
          : <BaixarRelatorio empresaId={e.id} destaque />}
      </div>
    </div>
  );
}

function SituacaoCredito({ s }: { s: string | null }) {
  if (s === "LIMPO") return <span className="tag bg-teal-100 text-teal-800">Limpo</span>;
  if (s === "RESTRICAO") return <span className="tag bg-red-100 text-red-800">Restrição</span>;
  return <span className="tag bg-slate-100 text-slate-600">Não consultado</span>;
}
