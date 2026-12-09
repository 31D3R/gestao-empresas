import { Prisma, type TipoCertidao } from "@prisma/client";
import { db } from "@/lib/db";
import { vincularSociosDaReceita } from "@/lib/qsa";
import { TIPOS_CERTIDAO, erroPedeLogin, exigeGovBr, falhaPermanente, statusCertidao, travadaPelaEquipe, ultimasPorTipo } from "@/lib/certidoes";
export { falhaPermanente };
import { provedorCNPJ, provedorCertidoes, provedorCredito } from "./index";
import type { DadosCNPJ, ProvedorCertidoes } from "./tipos";
import { concluir, emAndamento, limpar, marcar, reservar, type ItemAndamento } from "./andamento";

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
// Falha costuma ser instabilidade do órgão: o clique em "Atualizar consultas" só tenta de novo no dia seguinte (ou na hora, com "consultar de novo")
const DIAS_FALHA = 1;
const DIAS_FALHA_PERMANENTE = 30;
/**
 * Base legal da consulta de CPF do sócio (LGPD art. 7º). Com autorização do sócio: consentimento (inciso I).
 * Sem ela: proteção do crédito (inciso X), já que o crédito dos sócios pesa na análise de crédito da empresa.
 * Fica gravada em cada consulta para auditoria.
 */
export const baseLegalCPF = (consentiu: boolean) => (consentiu ? "CONSENTIMENTO" : "PROTECAO_CREDITO");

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
export async function emitirCertidoes(empresaId: string, usuarioId: string | null, forcar = false, soTipos?: TipoCertidao[]): Promise<Passo[]> {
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
  // Não insiste numa certidão que falhou há pouco. Instabilidade do órgão: só tenta de novo a partir do dia seguinte.
  // Falta de dado que só a empresa tem (login gov.br, certificado, município sem integração): espera 30 dias,
  // para cliques repetidos em "Atualizar consultas" não pagarem a mesma falha. "Consultar de novo" ignora a espera.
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
          ? `Não dá para emitir automático (${f.erro}). Registre esta certidão à mão. Para tentar antes de ${DIAS_FALHA_PERMANENTE} dias, marque "consultar de novo" e clique em "Atualizar consultas".`
          : `Falhou em ${f.criadoEm.toLocaleDateString("pt-BR")} (${f.erro}). Não há nova tentativa automática: clique em "Atualizar consultas" a partir de amanhã, ou marque "consultar de novo" para tentar agora.`,
      });
  }
  // Em paralelo: cada certidão pode levar dezenas de segundos no órgão
  const tipos = TIPOS_CERTIDAO.filter((t) => (!soTipos || soTipos.includes(t.tipo)) && p.tipos.includes(t.tipo) && !exigeGovBr(t.tipo, e.uf) && !pular.has(`CERTIDAO_${t.tipo}`) && !travadaPelaEquipe(ult.get(t.tipo)) && (forcar || statusCertidao(ult.get(t.tipo)) !== "OK"));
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

/**
 * Botão "Tentar de novo" das certidões: marca só as escolhidas como "carregando" e reserva a empresa.
 * Ignora a espera de falha recente (o clique é o pedido). Devolve as que vão ser tentadas, ou null se já tem rodada em andamento.
 */
export async function prepararCertidoes(empresaId: string, pedidas: TipoCertidao[]): Promise<TipoCertidao[] | null> {
  const p = provedorCertidoes();
  if (!p) return [];
  if ((await emAndamento(empresaId)).length) return null;
  // Confere de novo aqui (página velha ou pedido direto): não paga por certidão em dia nem por falha que nunca resolve
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { uf: true, certidoes: true } });
  const ult = ultimasPorTipo(e.certidoes);
  const consultas = await db.consulta.findMany({
    where: { empresaId, tipo: { in: pedidas.map((t) => `CERTIDAO_${t}` as const) } },
    orderBy: { criadoEm: "desc" }, select: { tipo: true, sucesso: true, erro: true },
  });
  const ultimaFalha = (t: TipoCertidao) => {
    const c = consultas.find((x) => x.tipo === `CERTIDAO_${t}`);
    return c && !c.sucesso ? c.erro : null;
  };
  const tipos = pedidas.filter((t) => {
    const erro = ultimaFalha(t);
    return p.tipos.includes(t) && !exigeGovBr(t, e.uf) && statusCertidao(ult.get(t)) !== "OK" && !travadaPelaEquipe(ult.get(t))
      && !falhaPermanente(erro) && !(t === "ESTADUAL" && erroPedeLogin(erro));
  });
  if (!tipos.length) return [];
  if (!(await reservar(empresaId))) return null;
  await marcar(empresaId, tipos as ItemAndamento[]);
  // A Receita não é consultada aqui: solta a linha de reserva (as certidões marcadas já seguram a empresa)
  await concluir(empresaId, "RECEITA");
  return tipos;
}

/** Roda a nova tentativa das certidões preparadas. Cada uma é gravada (e cobrada) quando o órgão responde. */
export async function tentarCertidoesDeNovo(empresaId: string, usuarioId: string | null, tipos: TipoCertidao[]): Promise<Passo[]> {
  try {
    return await emitirCertidoes(empresaId, usuarioId, true, tipos);
  } finally {
    await limpar(empresaId);
  }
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

/** Dívida ativa da União (lista de devedores da PGFN). Mesmo prazo de cache do crédito. */
export async function consultarDividaAtiva(empresaId: string, usuarioId: string | null, forcar = false): Promise<Passo> {
  try {
    return await dividaAtiva(empresaId, usuarioId, forcar);
  } finally {
    await concluir(empresaId, "DIVIDA");
  }
}

async function dividaAtiva(empresaId: string, usuarioId: string | null, forcar: boolean): Promise<Passo> {
  const item = "Dívida ativa da União";
  const p = provedorCertidoes();
  if (!p?.consultarDividaAtiva) return { item, ok: false, msg: "Consulta de dívida ativa ainda não ligada (falta a chave do fornecedor).", custo: 0 };
  const e = await db.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  if (!forcar && e.dividaAtivaEm && e.dividaAtivaEm > diasAtras(DIAS_CREDITO))
    return { item, ok: true, msg: `Consultada em ${e.dividaAtivaEm.toLocaleDateString("pt-BR")}, dentro do prazo de ${DIAS_CREDITO} dias.`, custo: 0 };
  const r = await p.consultarDividaAtiva(e.cnpj);
  await db.consulta.create({
    data: { tipo: "DIVIDA_ATIVA_UNIAO", provedor: r.provedor, documento: e.cnpj, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados), empresaId, usuarioId },
  });
  if (!r.ok || !r.dados) return { item, ok: false, msg: r.erro ?? "falhou", custo: r.custo };
  await db.empresa.update({ where: { id: empresaId }, data: { dividaAtivaTotal: r.dados.total, dividaAtivaEm: new Date() } });
  return { item, ok: true, msg: r.dados.consta ? `consta R$ ${r.dados.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} em dívida ativa` : "nada consta", custo: r.custo };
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

/**
 * Dados cadastrais do CPF (nome, nascimento, mãe, endereço, contato) para cadastrar o sócio só com o CPF.
 * Registrada em Consulta como as demais (custo e base legal). O sócio ainda não existe: liga-se depois.
 */
export async function consultarCadastroCPF(cpf: string, usuarioId: string | null) {
  const p = provedorCredito();
  if (!p?.consultarCadastroCPF) return { ok: false as const, erro: "Consulta de cadastro do CPF não ligada (falta a chave do fornecedor).", consultaId: null };
  const r = await p.consultarCadastroCPF(cpf);
  const c = await db.consulta.create({
    data: { tipo: "CPF_CADASTRO", provedor: r.provedor, documento: cpf, sucesso: r.ok, custo: r.custo, erro: r.erro, resposta: json(r.dados), usuarioId, baseLegal: baseLegalCPF(false) },
  });
  return r.ok && r.dados ? { ok: true as const, dados: r.dados, consultaId: c.id } : { ok: false as const, erro: r.erro ?? "falhou", consultaId: c.id };
}

/** Tudo o que alimenta o painel de saúde, de uma vez. */
export async function atualizarTudo(empresaId: string, usuarioId: string | null, forcar = false): Promise<Passo[]> {
  try {
    // Receita primeiro: UF e município alimentam as certidões, e o quadro societário vincula sócios
    // Só a empresa: o CPF de cada sócio é consultado na página do sócio
    const rec = await atualizarReceita(empresaId, usuarioId);
    const [certidoes, credito, divida] = await Promise.all([
      emitirCertidoes(empresaId, usuarioId, forcar),
      consultarCreditoEmpresa(empresaId, usuarioId, forcar),
      consultarDividaAtiva(empresaId, usuarioId, forcar),
    ]);
    return [rec, ...certidoes, credito, divida];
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
  if (provedorCertidoes()?.consultarDividaAtiva && (forcar || !e.dividaAtivaEm || e.dividaAtivaEm < diasAtras(DIAS_CREDITO))) itens.push("DIVIDA");
  if (provedorCertidoes()) {
    const ult = ultimasPorTipo(e.certidoes);
    for (const t of TIPOS_CERTIDAO) if (!exigeGovBr(t.tipo, e.uf) && !travadaPelaEquipe(ult.get(t.tipo)) && (forcar || statusCertidao(ult.get(t.tipo)) !== "OK")) itens.push(t.tipo as ItemAndamento);
  }
  await marcar(empresaId, itens);
  return true;
}
