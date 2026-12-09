import type { SituacaoCertidao, TipoCertidao } from "@prisma/client";
import type { AlvoCertidao, DadosCertidao, DividaAtiva, ProvedorCertidoes, ResultadoConsulta } from "./tipos";

/**
 * Infosimples (infosimples.com): emissão automática das 5 certidões.
 * Pré-pago, R$ 0,22 por consulta na 1ª faixa, franquia mínima de R$ 100/mês (03/12/2026).
 * Padrão da API v2: POST https://api.infosimples.com/api/v2/consultas/<rota>, token no corpo,
 * resposta { code, code_message, header: { price }, data: [...], site_receipts: [...] }. code 200 = ok.
 * Token só em variável de ambiente: INFOSIMPLES_TOKEN.
 * As rotas podem ser trocadas sem mexer no código com INFOSIMPLES_ROTAS='{"MUNICIPAL":"pref/sp/sao-paulo/cnd"}'.
 */
const BASE = "https://api.infosimples.com/api/v2/consultas";

const ROTAS_PADRAO: Record<TipoCertidao, string> = {
  FEDERAL: "receita-federal/pgfn",
  FGTS: "caixa/regularidade",
  TRABALHISTA: "tribunal/tst/cndt",
  ESTADUAL: "sefaz/certidao-debitos",
  MUNICIPAL: "pref/cnd",
};

function rotas(): Record<TipoCertidao, string> {
  try {
    return { ...ROTAS_PADRAO, ...(JSON.parse(process.env.INFOSIMPLES_ROTAS || "{}") as Partial<Record<TipoCertidao, string>>) };
  } catch {
    return ROTAS_PADRAO;
  }
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (v == null || v === "" ? undefined : String(v));

/** Aceita "dd/mm/aaaa", "aaaa-mm-dd" e com hora. */
export function lerData(v: unknown): Date | undefined {
  const s = str(v);
  if (!s) return undefined;
  const br = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return new Date(`${br[3]}-${br[2]}-${br[1]}T00:00:00Z`);
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`);
  return undefined;
}

function situacaoPor(d: Json, tipo: TipoCertidao): SituacaoCertidao {
  const texto = [d.situacao, d.tipo, d.certidao, d.titulo, d.mensagem].map((x) => str(x) ?? "").join(" ").toLowerCase();
  if (tipo === "FGTS") {
    // CRF: "regular" ou "irregular"
    if (/irregular/.test(texto)) return "POSITIVA";
    if (/regular/.test(texto) || d.crf) return "NEGATIVA";
  }
  const emitiu = d.conseguiu_emitir_certidao_negativa;
  if (emitiu === true || emitiu === "true") return /efeito/.test(texto) ? "POSITIVA_COM_EFEITO_NEGATIVA" : "NEGATIVA";
  if (/efeitos? de negativa/.test(texto)) return "POSITIVA_COM_EFEITO_NEGATIVA";
  if (emitiu === false || emitiu === "false" || /positiva|consta d[ée]bito|irregular/.test(texto)) return "POSITIVA";
  return "ERRO";
}

export function interpretar(tipo: TipoCertidao, j: Json): DadosCertidao {
  const d = ((Array.isArray(j.data) ? j.data[0] : j.data) ?? {}) as Json;
  const recibos = (Array.isArray(j.site_receipts) ? j.site_receipts : []) as string[];
  return {
    situacao: situacaoPor(d, tipo),
    emitidaEm: lerData(d.emissao_data ?? d.data_emissao ?? d.normalizado_expedicao ?? d.expedicao ?? d.validade_inicio_data ?? d.datahora) ?? new Date(),
    validade: lerData(d.validade_data ?? d.data_validade ?? d.normalizado_validade ?? d.validade_fim_data ?? d.validade) ?? null,
    codigo: str(d.certidao_codigo ?? d.numero_certidao ?? d.crf) ?? null,
    // Comprovante (PDF/HTML) guardado pela Infosimples. O link expira depois de um tempo.
    arquivoUrl: recibos[0] ?? null,
    mensagem: str(d.mensagem ?? d.observacoes) ?? null,
    bruto: d,
  };
}

async function emitir(tipo: TipoCertidao, alvo: AlvoCertidao): Promise<ResultadoConsulta<DadosCertidao>> {
  const token = process.env.INFOSIMPLES_TOKEN;
  if (!token) return { ok: false, provedor: "infosimples", custo: 0, erro: "INFOSIMPLES_TOKEN não configurado na Vercel." };
  const corpo = new URLSearchParams({ token, cnpj: alvo.cnpj, timeout: "300" });
  // Reaproveita certidão ainda válida em vez de emitir outra (mais rápido e não gera nova certidão)
  if (tipo !== "MUNICIPAL") corpo.set("preferencia_emissao", "2via");
  if (tipo === "ESTADUAL" || tipo === "MUNICIPAL") {
    if (!alvo.uf) return { ok: false, provedor: "infosimples", custo: 0, erro: "Empresa sem UF no cadastro." };
    corpo.set("uf", alvo.uf.toLowerCase());
  }
  if (tipo === "ESTADUAL" && alvo.inscricaoEstadual) corpo.set("ie", alvo.inscricaoEstadual);
  if (tipo === "MUNICIPAL") {
    if (!alvo.municipio) return { ok: false, provedor: "infosimples", custo: 0, erro: "Empresa sem município no cadastro." };
    corpo.set("municipio", alvo.municipio);
    if (alvo.inscricaoMunicipal) corpo.set("inscricao_municipal", alvo.inscricaoMunicipal);
  }
  try {
    const r = await fetch(`${BASE}/${rotas()[tipo]}`, {
      method: "POST",
      body: corpo,
      cache: "no-store",
      signal: AbortSignal.timeout(55000),
    });
    const j = (await r.json().catch(() => null)) as Json | null;
    if (!j) return { ok: false, provedor: "infosimples", custo: 0, erro: `HTTP ${r.status}` };
    const custo = Number((j.header as Json | undefined)?.price ?? 0) || 0;
    if (Number(j.code) !== 200) {
      const erros = Array.isArray(j.errors) ? (j.errors as string[]).join("; ") : "";
      return { ok: false, provedor: "infosimples", custo, erro: `${str(j.code_message) ?? `código ${j.code}`}${erros ? ` (${erros})` : ""}` };
    }
    return { ok: true, provedor: "infosimples", custo, dados: interpretar(tipo, j) };
  } catch (e) {
    return { ok: false, provedor: "infosimples", custo: 0, erro: (e as Error).message };
  }
}

/** "R$ 1.234,56", "1234.56" ou número. */
export function lerValor(v: unknown): number {
  if (typeof v === "number") return v;
  const s = str(v);
  if (!s) return 0;
  const limpo = s.replace(/[^\d,.-]/g, "");
  const n = limpo.includes(",") ? Number(limpo.replace(/\./g, "").replace(",", ".")) : Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

export function interpretarDivida(j: Json): DividaAtiva {
  const d = ((Array.isArray(j.data) ? j.data[0] : j.data) ?? {}) as Json;
  const naturezas = (Array.isArray(d.naturezas_debitos) ? d.naturezas_debitos : []) as Json[];
  const total = lerValor(d.total_divida);
  return {
    consta: total > 0 || naturezas.length > 0,
    total,
    tributario: lerValor(d.total_tributario),
    naoTributario: lerValor(d.total_nao_tributario),
    naturezas: naturezas.map((n) => ({
      descricao: str(n.descricao) ?? "Sem descrição",
      total: lerValor(n.total),
      debitos: (Array.isArray(n.debitos) ? n.debitos : []).map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : { valor: x })),
    })),
    bruto: d,
  };
}

/**
 * Lista de devedores da PGFN (dívida ativa da União): total, tributário, não tributário e débitos por natureza.
 * Rota padrão receita-federal/pgfn/devedores (trocável com INFOSIMPLES_ROTAS='{"DEVEDORES":"..."}').
 * Código 612 (a consulta não retornou dados) = CNPJ fora da lista de devedores: nada consta.
 */
async function consultarDividaAtiva(cnpj: string): Promise<ResultadoConsulta<DividaAtiva>> {
  const token = process.env.INFOSIMPLES_TOKEN;
  if (!token) return { ok: false, provedor: "infosimples", custo: 0, erro: "INFOSIMPLES_TOKEN não configurado na Vercel." };
  let rota = "receita-federal/pgfn/devedores";
  try { rota = (JSON.parse(process.env.INFOSIMPLES_ROTAS || "{}") as { DEVEDORES?: string }).DEVEDORES ?? rota; } catch { /* usa a padrão */ }
  try {
    const r = await fetch(`${BASE}/${rota}`, {
      method: "POST",
      body: new URLSearchParams({ token, cnpj, timeout: "300" }),
      cache: "no-store",
      signal: AbortSignal.timeout(55000),
    });
    const j = (await r.json().catch(() => null)) as Json | null;
    if (!j) return { ok: false, provedor: "infosimples", custo: 0, erro: `HTTP ${r.status}` };
    const custo = Number((j.header as Json | undefined)?.price ?? 0) || 0;
    if (Number(j.code) === 612)
      return { ok: true, provedor: "infosimples", custo, dados: { consta: false, total: 0, tributario: 0, naoTributario: 0, naturezas: [], bruto: j.code_message ?? null } };
    if (Number(j.code) !== 200) {
      const erros = Array.isArray(j.errors) ? (j.errors as string[]).join("; ") : "";
      return { ok: false, provedor: "infosimples", custo, erro: `${str(j.code_message) ?? `código ${j.code}`}${erros ? ` (${erros})` : ""}` };
    }
    return { ok: true, provedor: "infosimples", custo, dados: interpretarDivida(j) };
  } catch (e) {
    return { ok: false, provedor: "infosimples", custo: 0, erro: (e as Error).message };
  }
}

export const infosimples: ProvedorCertidoes = {
  nome: "infosimples",
  tipos: ["FEDERAL", "FGTS", "TRABALHISTA", "ESTADUAL", "MUNICIPAL"],
  emitir,
  consultarDividaAtiva,
};
