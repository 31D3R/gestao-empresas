import { Prisma, type TipoCertidao } from "@prisma/client";
import { db } from "@/lib/db";
import { vincularSociosDaReceita } from "@/lib/qsa";
import { TIPOS_CERTIDAO, exigeGovBr, statusCertidao, ultimasPorTipo } from "@/lib/certidoes";
import { provedorCNPJ, provedorCertidoes, provedorCredito } from "./index";
import type { DadosCNPJ, ProvedorCertidoes } from "./tipos";
import { concluir, emAndamento, itemCPF, limpar, marcar, reservar, type ItemAndamento } from "./andamento";

/**
 * Orquestra as consultas automáticas. Toda chamada a provedor gera um registro em Consulta
 * (quem pediu, quando, provedor, custo, resposta): é a trilha de auditoria exigida pela LGPD
 * e o controle de gasto.
 *
 * Cache: não paga de novo se já existe resultado recente.
 *  - Crédito (CPF e CNPJ): CACHE_CREDITO_DIAS (padrão 30)
 *  - Certidões: só emite quando a última está faltando, vencida, com pendência ou vencendo em até 15 dias
 *  - Receita: grátis, sempre atualiza quando pedido
 */
const DIAS_CREDITO = Number(process.env.CACHE_CREDITO_DIAS ?? 30);
// Falha costuma ser instabilidade do órgão: tenta de novo no dia seguinte (o cron faz isso sozinho)
const DIAS_FALHA = 1;
const DIAS_FALHA_PERMANENTE = 30;
/** Erro que não se resolve sozinho: falta login/certificado/parâmetro ou o órgão não é atendido. */
/**
 * Base legal da consulta de CPF do sócio (LGPD art. 7º). Com autorização do sócio: consentimento (inciso I).
 * Sem ela: proteção do crédito (inciso X), já que o crédito dos sócios pesa na análise de crédito da empresa.
 * Fica gravada em cada consulta para auditoria.
 */
export const baseLegalCPF = (consentiu: boolean) => (consentiu ? "CONSENTIMENTO" : "PROTECAO_CREDITO");

export const falhaPermanente = (erro?: string | null) =>
  /par[aâ]metros? obrigat|login_cpf|pkcs12|certificado|n[aã]o (é |e )?suportad|n[aã]o atendid|sem UF|sem munic/i.test(erro ?? "");
const TEXTO_SITUACAO = {
  NEGATIVA: "em dia",
  POSITIVA_COM_EFEITO_NEGATIVA: "em dia (positiva com efeito de negativa)",
  POSITIVA: "com pendência: veja o motivo no card da certidão",
  ERRO: "o órgão não emitiu; veja o motivo no card da certidão",
} as const;
const diasAtras = (d: number) => new Date(Date.now() - d * 864e5);
const json = (v: unknown) => (v == null ? undefined : (v as Prisma.InputJsonValue));

export interface Passo { item: string; ok: boolean; msg: string; custo: number }

export function normalizarSituacao(s?: string | null) {
  return s ? s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase() : null;
}

export function camposDaReceita(d: DadosCNPJ) {
  return {
    razaoSocial: d.razaoSocial,
    nomeFantasia: d.nomeFantasia ?? null,
    situacaoCadastral: normalizarSituacao(d.situacaoCadastral),
    dataAbertura: d.dataAbertura ? new Date(d.dataAbertura) : null,
    naturezaJuridica: d.naturezaJuridica ?? null,
    porte: d.porte ?? null,
    regimeTributario: d.regimeTributario ?? null,
    capitalSocial: d.capitalSocial ?? null,
    cnaePrincipal: d.cnaePrincipal ?? null,
    cnaesSecundarios: d.cnaesSecundarios ?? [],
    email: d.email ?? null,
    telefone: d.telefone ?? null,
    cep: d.cep ?? null,
    logradouro: d.logradouro ?? null,
    numero: d.numero ?? null,
    complemento: d.complemento ?? null,
    bairro: d.bairro ?? null,
    municipio: d.municipio ?? null,
    uf: d.uf ?? null,
    dadosReceita: { qsa: d.qsa, bruto: d.bruto } as unknown as Prisma.InputJsonValue,
    receitaAtualizadaEm: new Date(),
  };
}

/** Situação cadastral na Receita (fontes gratuitas). Não sobrescreve dados editados à mão como regime. */
export async function atualizarReceita(empresaId: string, usuarioId: string | null): Promise<Passo> {
  try {
    return await receita(empresaId, usuarioId);
  } finally {
    await concluir(empresaId, "RECEITA");
  }
}

async function receita(empresaId: string, usuarioId: string | null): Promise<Passo> {
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  const r = await provedorCNPJ().consultarCNPJ(e.cnpj);
  await db.consulta.create({
    data: { tipo: "CNPJ_RECEITA", provedor: r.provedor, documento: e.cnpj, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados?.bruto), empresaId, usuarioId },
  });
  if (!r.ok || !r.dados) return { item: "Receita Federal", ok: false, msg: r.erro ?? "falhou", custo: 0 };
  const campos = camposDaReceita(r.dados);
  await db.empresa.update({ where: { id: empresaId }, data: { ...campos, regimeTributario: campos.regimeTributario ?? e.regimeTributario } });
  const vinculados = await vincularSociosDaReceita(empresaId, r.dados.qsa);
  return { item: "Receita Federal", ok: true, msg: `Situação: ${campos.situacaoCadastral ?? "—"}${vinculados ? ` · ${vinculados} sócio(s) do quadro da Receita vinculado(s)` : ""}`, custo: 0 };
}

/** Emite as certidões que estão faltando, vencidas, com pendência ou vencendo. */
export async function emitirCertidoes(empresaId: string, usuarioId: string | null, forcar = false): Promise<Passo[]> {
  const p = provedorCertidoes();
  const todos = TIPOS_CERTIDAO.map((t) => t.tipo as ItemAndamento);
  if (!p) {
    for (const t of todos) await concluir(empresaId, t);
    return [{ item: "Certidões", ok: false, msg: "Emissão automática ainda não ligada (falta a chave do fornecedor).", custo: 0 }];
  }
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId }, include: { certidoes: true } });
  const ult = ultimasPorTipo(e.certidoes);
  const passos: Passo[] = [];
  const alvo = { cnpj: e.cnpj, uf: e.uf, municipio: e.municipio, inscricaoEstadual: e.inscricaoEstadual, inscricaoMunicipal: e.inscricaoMunicipal };
  // Não insiste numa certidão que falhou há pouco. Instabilidade do órgão: tenta no dia seguinte.
  // Falta de dado que só a empresa tem (login gov.br, certificado, município sem integração): espera 30 dias,
  // para o cron não pagar a mesma falha todo dia.
  const recentes = forcar ? [] : await db.consulta.findMany({
    where: { empresaId, criadoEm: { gt: diasAtras(DIAS_FALHA_PERMANENTE) }, tipo: { in: TIPOS_CERTIDAO.map((t) => `CERTIDAO_${t.tipo}` as const) } },
    orderBy: { criadoEm: "desc" },
    select: { tipo: true, sucesso: true, erro: true, criadoEm: true },
  });
  const pular = new Set<string>();
  for (const f of recentes.filter((f, i) => recentes.findIndex((g) => g.tipo === f.tipo) === i)) {
    if (f.sucesso) continue;
    const permanente = falhaPermanente(f.erro);
    if (!permanente && f.criadoEm < diasAtras(DIAS_FALHA)) continue;
    const t = TIPOS_CERTIDAO.find((x) => `CERTIDAO_${x.tipo}` === f.tipo)!;
    pular.add(f.tipo);
    if (statusCertidao(ult.get(t.tipo)) !== "OK")
      passos.push({
        item: t.nome, ok: false, custo: 0,
        msg: permanente
          ? `Não dá para emitir automático (${f.erro}). Registre esta certidão à mão. Nova tentativa só em ${DIAS_FALHA_PERMANENTE} dias ou se marcar "consultar de novo".`
          : `Falhou em ${f.criadoEm.toLocaleDateString("pt-BR")} (${f.erro}). Nova tentativa automática amanhã, ou marque "consultar de novo".`,
      });
  }
  // Em paralelo: cada certidão pode levar dezenas de segundos no órgão
  const tipos = TIPOS_CERTIDAO.filter((t) => p.tipos.includes(t.tipo) && !exigeGovBr(t.tipo, e.uf) && !pular.has(`CERTIDAO_${t.tipo}`) && (forcar || statusCertidao(ult.get(t.tipo)) !== "OK"));
  const nomes = new Map(TIPOS_CERTIDAO.map((t) => [t.tipo, t.nome] as [TipoCertidao, string]));
  // As que não vão ser emitidas agora saem do "carregando" na hora
  for (const t of todos) if (!tipos.some((x) => x.tipo === t)) await concluir(empresaId, t);
  const gravarCertidao = async (tipo: TipoCertidao, r: Awaited<ReturnType<ProvedorCertidoes["emitir"]>>) => {
    const t = { tipo };
    await db.consulta.create({
      data: { tipo: `CERTIDAO_${t.tipo}`, provedor: r.provedor, documento: e.cnpj, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados?.bruto), empresaId, usuarioId },
    });
    if (r.ok && r.dados) {
      await db.certidao.create({
        data: {
          empresaId, tipo: t.tipo, situacao: r.dados.situacao, emitidaEm: r.dados.emitidaEm, validade: r.dados.validade ?? null,
          codigo: r.dados.codigo ?? null, arquivoUrl: r.dados.arquivoUrl ?? null, mensagem: r.dados.mensagem ?? null, provedor: r.provedor,
        },
      });
    }
    passos.push({ item: nomes.get(t.tipo)!, ok: r.ok && r.dados!.situacao !== "ERRO", msg: r.ok ? TEXTO_SITUACAO[r.dados!.situacao] : r.erro ?? "falhou", custo: r.custo });
  };
  // Cada certidão é gravada assim que o órgão responde, para a tela atualizar uma a uma
  await Promise.all(tipos.map(async (t) => {
    try {
      const r = await p.emitir(t.tipo, alvo);
      await gravarCertidao(t.tipo, r);
    } finally {
      await concluir(empresaId, t.tipo);
    }
  }));
  if (!passos.length) passos.push({ item: "Certidões", ok: true, msg: "Todas em dia, nada a emitir.", custo: 0 });
  return passos;
}

/** Crédito do CNPJ (negativações, protestos, score da empresa). */
export async function consultarCreditoEmpresa(empresaId: string, usuarioId: string | null, forcar = false): Promise<Passo> {
  try {
    return await creditoEmpresa(empresaId, usuarioId, forcar);
  } finally {
    await concluir(empresaId, "CREDITO");
  }
}

async function creditoEmpresa(empresaId: string, usuarioId: string | null, forcar: boolean): Promise<Passo> {
  const p = provedorCredito();
  if (!p) return { item: "Crédito do CNPJ", ok: false, msg: "Consulta de crédito ainda não ligada (falta a chave do fornecedor).", custo: 0 };
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  if (!forcar && e.creditoAtualizadoEm && e.creditoAtualizadoEm > diasAtras(DIAS_CREDITO))
    return { item: "Crédito do CNPJ", ok: true, msg: `Consultado em ${e.creditoAtualizadoEm.toLocaleDateString("pt-BR")}, dentro do prazo de ${DIAS_CREDITO} dias.`, custo: 0 };
  const r = await p.consultarCNPJ(e.cnpj);
  await db.consulta.create({
    data: { tipo: "CNPJ_CREDITO", provedor: r.provedor, documento: e.cnpj, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados), empresaId, usuarioId },
  });
  if (!r.ok || !r.dados) return { item: "Crédito do CNPJ", ok: false, msg: r.erro ?? "falhou", custo: r.custo };
  await db.empresa.update({ where: { id: empresaId }, data: { situacaoCredito: r.dados.situacao, scoreCredito: r.dados.score ?? null, creditoAtualizadoEm: new Date() } });
  return { item: "Crédito do CNPJ", ok: true, msg: r.dados.situacao === "LIMPO" ? "sem restrição" : `${r.dados.pendencias.length} pendência(s)`, custo: r.custo };
}

/** Crédito do CPF do sócio. Só roda com consentimento LGPD registrado. */
export async function consultarCreditoSocio(socioId: string, usuarioId: string | null, forcar = false): Promise<Passo> {
  const s = await db.socio.findUniqueOrThrow({ where: { id: socioId } });
  const item = `CPF de ${s.nome.split(" ")[0]}`;
  const p = provedorCredito();
  if (!p) return { item, ok: false, msg: "Consulta de crédito ainda não ligada (falta a chave do fornecedor).", custo: 0 };
  if (!forcar && s.creditoAtualizadoEm && s.creditoAtualizadoEm > diasAtras(DIAS_CREDITO))
    return { item, ok: true, msg: `Consultado em ${s.creditoAtualizadoEm.toLocaleDateString("pt-BR")}, dentro do prazo de ${DIAS_CREDITO} dias.`, custo: 0 };
  const r = await p.consultarCPF(s.cpf);
  await db.consulta.create({
    data: { tipo: "CPF_CREDITO", provedor: r.provedor, documento: s.cpf, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados), socioId, usuarioId, baseLegal: baseLegalCPF(s.consentimentoConsulta) },
  });
  if (!r.ok || !r.dados) return { item, ok: false, msg: r.erro ?? "falhou", custo: r.custo };
  await db.socio.update({ where: { id: socioId }, data: { situacaoCredito: r.dados.situacao, scoreCredito: r.dados.score ?? null, creditoAtualizadoEm: new Date() } });
  return { item, ok: true, msg: r.dados.situacao === "LIMPO" ? "nome limpo" : `${r.dados.pendencias.length} pendência(s)`, custo: r.custo };
}

/** Tudo o que alimenta o painel de saúde, de uma vez. */
export async function atualizarTudo(empresaId: string, usuarioId: string | null, forcar = false): Promise<Passo[]> {
  try {
    // Receita primeiro: UF e município alimentam as certidões, e o quadro societário vincula sócios
    let rec: Passo;
    let socios: string[];
    try {
      rec = await receita(empresaId, usuarioId);
      // A Receita pode ter vinculado sócios novos: marca agora os CPFs que vão ser consultados.
      // Marca antes de soltar a RECEITA para a empresa não ficar livre para outra rodada no meio.
      socios = (await db.empresaSocio.findMany({ where: { empresaId }, select: { socioId: true } })).map((s) => s.socioId);
      await marcar(empresaId, (await sociosParaConsultar(socios, forcar)).map(itemCPF));
    } finally {
      await concluir(empresaId, "RECEITA");
    }
    const cpf = async (socioId: string) => {
      try {
        return await consultarCreditoSocio(socioId, usuarioId, forcar);
      } finally {
        await concluir(empresaId, itemCPF(socioId));
      }
    };
    const [certidoes, credito, ...cpfs] = await Promise.all([
      emitirCertidoes(empresaId, usuarioId, forcar),
      consultarCreditoEmpresa(empresaId, usuarioId, forcar),
      ...socios.map(cpf),
    ]);
    return [rec, ...certidoes, credito, ...cpfs];
  } finally {
    // Nada fica "carregando" para sempre, mesmo se algo der erro no meio
    await limpar(empresaId);
  }
}

/**
 * Marca na hora o que vai ser consultado (a tela já abre com "carregando" nesses itens).
 * Devolve false se já tem uma rodada em andamento para esta empresa.
 */
export async function prepararConsultas(empresaId: string, forcar = false): Promise<boolean> {
  if ((await emAndamento(empresaId)).length) return false;
  // Dois pedidos ao mesmo tempo: só um passa daqui (evita consulta paga em dobro)
  if (!(await reservar(empresaId))) return false;
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId }, include: { certidoes: true } });
  const itens: ItemAndamento[] = [];
  if (provedorCredito() && (forcar || !e.creditoAtualizadoEm || e.creditoAtualizadoEm < diasAtras(DIAS_CREDITO))) itens.push("CREDITO");
  if (provedorCertidoes()) {
    const ult = ultimasPorTipo(e.certidoes);
    for (const t of TIPOS_CERTIDAO) if (!exigeGovBr(t.tipo, e.uf) && (forcar || statusCertidao(ult.get(t.tipo)) !== "OK")) itens.push(t.tipo as ItemAndamento);
  }
  const socios = (await db.empresaSocio.findMany({ where: { empresaId }, select: { socioId: true } })).map((s) => s.socioId);
  itens.push(...(await sociosParaConsultar(socios, forcar)).map(itemCPF));
  await marcar(empresaId, itens);
  return true;
}

/** Sócios cujo CPF vai mesmo ser consultado: tem autorização LGPD e a consulta venceu (ou forçada). */
async function sociosParaConsultar(ids: string[], forcar: boolean): Promise<string[]> {
  if (!ids.length || !provedorCredito()) return [];
  const l = await db.socio.findMany({
    where: { id: { in: ids }, ...(forcar ? {} : { OR: [{ creditoAtualizadoEm: null }, { creditoAtualizadoEm: { lt: diasAtras(DIAS_CREDITO) } }] }) },
    select: { id: true },
  });
  return l.map((s) => s.id);
}

// Rodada automática ao abrir a empresa: no máximo uma a cada 6 horas (o resto o cron diário faz)
const HORAS_ENTRE_RODADAS_AUTOMATICAS = 6;

/** A empresa está com consulta faltando ou vencida e não teve rodada recente? */
export async function precisaAtualizar(empresaId: string): Promise<boolean> {
  const ultima = await db.consulta.findFirst({ where: { empresaId, tipo: "CNPJ_RECEITA" }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } });
  if (ultima && ultima.criadoEm > new Date(Date.now() - HORAS_ENTRE_RODADAS_AUTOMATICAS * 3600e3)) return false;
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId }, include: { certidoes: true } });
  if (!e.receitaAtualizadaEm || e.receitaAtualizadaEm < diasAtras(30)) return true;
  if (provedorCredito() && (!e.creditoAtualizadoEm || e.creditoAtualizadoEm < diasAtras(DIAS_CREDITO))) return true;
  if (provedorCertidoes()) {
    const ult = ultimasPorTipo(e.certidoes);
    if (TIPOS_CERTIDAO.some((t) => !exigeGovBr(t.tipo, e.uf) && statusCertidao(ult.get(t.tipo)) !== "OK")) return true;
  }
  const socios = (await db.empresaSocio.findMany({ where: { empresaId }, select: { socioId: true } })).map((s) => s.socioId);
  return (await sociosParaConsultar(socios, false)).length > 0;
}
