import type { DadosPessoaFisica, Pendencia, ProvedorCredito, ResultadoConsulta, ResultadoCredito } from "./tipos";

/**
 * Direct Data (directd.com.br), bureau QUOD. Pré-pago, sem mensalidade.
 * Usa duas APIs por documento (preços públicos em 03/12/2026):
 *  - Score: R$ 1,98  (score 0-1000 e faixa)
 *  - DetalhamentoNegativo: R$ 2,38  (negativações com credor e valor, protestos, ações, cheques)
 * Token só em variável de ambiente: DIRECTD_TOKEN. A API recebe o token na URL (padrão deles),
 * por isso a URL nunca é gravada em log nem no banco.
 */
// Endereço da documentação pública. O painel novo mostra api.app.directd.com.br: dá para trocar sem mexer no código.
const BASE = (process.env.DIRECTD_BASE_URL || "https://apiv3.directd.com.br/api").replace(/\/$/, "");
const PRECO_SCORE = Number(process.env.DIRECTD_PRECO_SCORE ?? 1.98);
const PRECO_NEGATIVO = Number(process.env.DIRECTD_PRECO_NEGATIVO ?? 2.38);
// Cadastro PF Básica (CadastroPessoaFisica): nome, nascimento, mãe, endereços, telefones, e-mails
const PRECO_CADASTRO = Number(process.env.DIRECTD_PRECO_CADASTRO ?? 0.16);

type Json = Record<string, unknown>;
const arr = (v: unknown) => (Array.isArray(v) ? (v as Json[]) : []);
const num = (v: unknown) => {
  if (v == null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
};
const str = (v: unknown) => (v == null || v === "" ? undefined : String(v));

async function chamar(api: string, param: "CPF" | "CNPJ", doc: string): Promise<Json> {
  const token = process.env.DIRECTD_TOKEN;
  if (!token) throw new Error("DIRECTD_TOKEN não configurado na Vercel.");
  const url = `${BASE}/${api}?${param}=${doc}&TOKEN=${encodeURIComponent(token)}`;
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(45000), headers: { Accept: "application/json" } });
  const texto = await r.text().catch(() => "");
  let j: Json | null = null;
  try { j = JSON.parse(texto) as Json; } catch { /* resposta não é JSON */ }
  const meta = ((j?.metaDados ?? {}) as Json);
  // Mostra o motivo que a Direct Data devolve (saldo, token, API não habilitada...), nunca a URL com o token
  if (!r.ok || !j) {
    const motivo = str(meta.mensagem) ?? str(j?.message) ?? str(j?.mensagem) ?? texto.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160).split(token).join("***");
    throw new Error(`${api}: HTTP ${r.status}${motivo ? ` (${motivo})` : ""}`);
  }
  // Sem "retorno" a consulta falhou; o motivo vem em metaDados.mensagem
  if (!j.retorno) throw new Error(`${api}: ${str(meta.mensagem) ?? str(meta.resultado) ?? "sem retorno"}`);
  return j;
}

function interpretar(score: Json | null, negativo: Json | null, pessoa: "pessoaFisica" | "pessoaJuridica"): ResultadoCredito {
  const sc = ((score?.retorno as Json | undefined)?.[pessoa] ?? {}) as Json;
  const pf = (((negativo?.retorno as Json | undefined)?.[pessoa] as Json | undefined)?.pendenciaFinanceira ?? {}) as Json;
  const pend: Pendencia[] = [];
  for (const n of arr(pf.negativacoes))
    pend.push({ tipo: "NEGATIVACAO", credor: str(n.nomeEmpresa), valor: num(n.valor), data: str(n.dataOcorrencia) ?? str(n.dataInclusao), detalhe: str(n.motivo) });
  let protestos = 0;
  for (const p of arr(pf.protestos)) {
    const cart = arr(p.cartorios);
    const qtd = cart.reduce((s, c) => s + (num(c.quantidadeProtestos) ?? 1), 0) || 1;
    protestos += qtd;
    pend.push({ tipo: "PROTESTO", valor: num(p.valorTotal), detalhe: [`${qtd} protesto(s)`, str(cart[0]?.nome), str(cart[0]?.cidade)].filter(Boolean).join(" · ") });
  }
  for (const a of arr(pf.acoesJudiciais))
    pend.push({ tipo: "ACAO_JUDICIAL", credor: str(a.autorProcesso), valor: num(a.valor), data: str(a.dataAjuizamento), detalhe: [str(a.tipoProcesso), str(a.comarca)].filter(Boolean).join(" · ") });
  for (const a of arr(pf.recuperacoesJudiciaisFalencia))
    pend.push({ tipo: "FALENCIA", valor: num(a.valor), data: str(a.dataAjuizamento), detalhe: str(a.tipoProcesso) });
  for (const c of arr(pf.chequesSemFundo))
    pend.push({ tipo: "CHEQUE", detalhe: `${num(c.quantidadeOcorrencia) ?? 1} cheque(s) sem fundo · ${str(c.nomeAgencia) ?? ""}`.trim(), data: str(c.dataUltimaOcorrencia) });

  const total = num(pf.totalPendencia) ?? pend.reduce((s, p) => s + (p.valor ?? 0), 0);
  return {
    // Negativação, protesto, falência ou cheque sem fundo = restrição. Ação judicial sozinha não suja o nome.
    situacao: pend.some((p) => p.tipo !== "ACAO_JUDICIAL") ? "RESTRICAO" : "LIMPO",
    score: num(sc.score),
    faixa: str(sc.faixaScore),
    pendencias: pend,
    protestos,
    valorTotal: total || undefined,
    bruto: { score: score?.retorno ?? null, negativo: negativo?.retorno ?? null },
  };
}

async function consultar(param: "CPF" | "CNPJ", doc: string): Promise<ResultadoConsulta<ResultadoCredito>> {
  const pessoa = param === "CPF" ? "pessoaFisica" : "pessoaJuridica";
  const [s, n] = await Promise.allSettled([chamar("Score", param, doc), chamar("DetalhamentoNegativo", param, doc)]);
  const custo = Math.round(((s.status === "fulfilled" ? PRECO_SCORE : 0) + (n.status === "fulfilled" ? PRECO_NEGATIVO : 0)) * 100) / 100;
  // Sem o detalhamento negativo não dá para afirmar "nome limpo": trata como falha
  if (n.status === "rejected") {
    return { ok: false, provedor: "directdata", custo, erro: (n.reason as Error).message };
  }
  const dados = interpretar(s.status === "fulfilled" ? s.value : null, n.value, pessoa);
  return { ok: true, provedor: "directdata", custo, dados, erro: s.status === "rejected" ? `Score indisponível: ${(s.reason as Error).message}` : undefined };
}

/** "dd/mm/aaaa" ou ISO -> "aaaa-mm-dd" */
const dataISO = (v: unknown) => {
  const t = str(v);
  if (!t) return undefined;
  const br = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : undefined;
};

async function cadastroCPF(cpf: string): Promise<ResultadoConsulta<DadosPessoaFisica>> {
  try {
    const j = await chamar("CadastroPessoaFisica", "CPF", cpf);
    const r = (j.retorno ?? {}) as Json;
    const end = arr(r.enderecos)[0] ?? {};
    const tels = arr(r.telefones);
    const tel = tels.find((t) => t.whatsApp === true || t.whatsApp === "true") ?? tels[0];
    return {
      ok: true, provedor: "directdata", custo: PRECO_CADASTRO,
      dados: {
        nome: str(r.nome), dataNascimento: dataISO(r.dataNascimento), nomeMae: str(r.nomeMae),
        email: str(arr(r.emails)[0]?.enderecoEmail), telefone: str(tel?.telefoneComDDD),
        cep: str(end.cep), logradouro: str(end.logradouro), numero: str(end.numero), complemento: str(end.complemento),
        bairro: str(end.bairro), municipio: str(end.cidade), uf: str(end.uf),
        bruto: r,
      },
    };
  } catch (e) {
    return { ok: false, provedor: "directdata", custo: 0, erro: (e as Error).message };
  }
}

export const directData: ProvedorCredito = {
  nome: "directdata",
  consultarCadastroCPF: cadastroCPF,
  consultarCPF: (cpf) => consultar("CPF", cpf),
  consultarCNPJ: (cnpj) => consultar("CNPJ", cnpj),
};

// exportado para teste
export const _interpretar = interpretar;
