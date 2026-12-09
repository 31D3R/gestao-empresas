import type { TipoCertidao, SituacaoCertidao } from "@prisma/client";

export const TIPOS_CERTIDAO: { tipo: TipoCertidao; nome: string; link?: string }[] = [
  // Endereços conferidos em 03/12/2026. A Receita trocou o serviço antigo (solucoes.receita...) pelo novo em 2025.
  { tipo: "FEDERAL", nome: "Federal (Receita/PGFN)", link: "https://servicos.receitafederal.gov.br/servico/certidoes/#/home/cnpj" },
  { tipo: "FGTS", nome: "FGTS (CRF Caixa)", link: "https://consulta-crf.caixa.gov.br/" },
  { tipo: "TRABALHISTA", nome: "Trabalhista (CNDT/TST)", link: "https://cndt-certidao.tst.jus.br/" },
  { tipo: "ESTADUAL", nome: "Estadual (SEFAZ)" },
  { tipo: "MUNICIPAL", nome: "Municipal (Prefeitura)" },
];

/** Sites estaduais que emitem a certidão pela internet. Os demais ficam sem link até alguém precisar. */
const SITE_ESTADUAL: Record<string, string> = {
  // Botão "Solicitar serviço" da página oficial (mg.gov.br): entra com gov.br prata/ouro
  MG: "https://cdt.fazenda.mg.gov.br/",
};

/** Link de emissão no site oficial para este tipo, considerando a UF da empresa. */
/** Sites municipais conferidos (cidade sem acento em maiúsculas / UF). */
const SITE_MUNICIPAL: Record<string, string> = {
  "BELO HORIZONTE/MG": "https://cnd.pbh.gov.br/CNDOnline/",
};

export function linkEmissao(tipo: TipoCertidao, uf?: string | null, municipio?: string | null) {
  if (tipo === "ESTADUAL") {
    const sigla = uf?.trim().toUpperCase();
    if (!sigla) return undefined;
    // Sem site conferido para o estado: abre a busca já com a UF (a Sefaz de cada estado tem o seu)
    return SITE_ESTADUAL[sigla] ?? `https://www.google.com/search?q=${encodeURIComponent(`emitir certidão negativa de débitos estaduais sefaz ${sigla}`)}`;
  }
  // Cada prefeitura tem o seu site: as conferidas abrem direto; as outras, a busca já com a cidade da empresa
  if (tipo === "MUNICIPAL") {
    const chave = `${(municipio ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase()}/${uf?.trim().toUpperCase() ?? ""}`;
    if (SITE_MUNICIPAL[chave]) return SITE_MUNICIPAL[chave];
  }
  if (tipo === "MUNICIPAL")
    return municipio ? `https://www.google.com/search?q=${encodeURIComponent(`certidão negativa de débitos municipais prefeitura ${municipio} ${uf ?? ""}`.trim())}` : undefined;
  return TIPOS_CERTIDAO.find((t) => t.tipo === tipo)?.link;
}

export const SITUACOES: { valor: SituacaoCertidao; rotulo: string }[] = [
  { valor: "NEGATIVA", rotulo: "Negativa" },
  { valor: "POSITIVA_COM_EFEITO_NEGATIVA", rotulo: "Positiva com efeito de negativa" },
  { valor: "POSITIVA", rotulo: "Positiva (pendência)" },
  { valor: "ERRO", rotulo: "Não foi possível emitir" },
];

export type StatusCert = "OK" | "VENCENDO" | "VENCIDA" | "PENDENCIA" | "FALTANDO";

export function statusCertidao(c?: { situacao: SituacaoCertidao; validade: Date | null } | null, hoje = new Date()): StatusCert {
  if (!c) return "FALTANDO";
  if (c.situacao === "POSITIVA" || c.situacao === "ERRO") return "PENDENCIA";
  if (c.validade && c.validade < hoje) return "VENCIDA";
  if (c.validade && c.validade.getTime() - hoje.getTime() < 15 * 864e5) return "VENCENDO";
  return "OK";
}

export const ESTILO_STATUS: Record<StatusCert, { rotulo: string; cls: string }> = {
  OK: { rotulo: "Em dia", cls: "bg-teal-100 text-teal-800" },
  VENCENDO: { rotulo: "Vence em breve", cls: "bg-amber-100 text-amber-800" },
  VENCIDA: { rotulo: "Vencida", cls: "bg-red-100 text-red-800" },
  PENDENCIA: { rotulo: "Com pendência", cls: "bg-red-100 text-red-800" },
  FALTANDO: { rotulo: "Não emitida", cls: "bg-slate-100 text-slate-600" },
};

/**
 * Certidão registrada pela equipe (PDF, print ou à mão), emitida (não "não foi possível emitir") e ainda não vencida: a consulta automática não mexe nela,
 * nem em "Atualizar consultas" com "consultar de novo". Depois de vencer, volta a ser emitida normalmente.
 */
export const travadaPelaEquipe = (c?: { provedor: string | null; validade: Date | null; situacao: SituacaoCertidao } | null, hoje = new Date()) =>
  !!c && !c.provedor && c.situacao !== "ERRO" && (!c.validade || c.validade >= hoje);

/** Última certidão de cada tipo. */
export function ultimasPorTipo<T extends { tipo: TipoCertidao; emitidaEm: Date; criadoEm?: Date }>(lista: T[]) {
  const m = new Map<TipoCertidao, T>();
  // Mesma data de emissão: vale a registrada por último
  const ordem = (a: T, b: T) => b.emitidaEm.getTime() - a.emitidaEm.getTime() || (b.criadoEm?.getTime() ?? 0) - (a.criadoEm?.getTime() ?? 0);
  for (const c of [...lista].sort(ordem)) if (!m.has(c.tipo)) m.set(c.tipo, c);
  return m;
}

/** Certidão estadual de MG: o site da Fazenda exige login gov.br ou certificado. Não tenta automático (falharia e poderia cobrar). */
export const exigeGovBr = (tipo: string, uf: string | null) => tipo === "ESTADUAL" && uf?.trim().toUpperCase() === "MG";
/** O fornecedor respondeu que o site do órgão exige login gov.br ou certificado: emissão tem que ser manual. */
export const erroPedeLogin = (erro?: string | null) => /login_cpf|login_senha|pkcs12|gov\.br|certificado/i.test(erro ?? "");
/** Erro que não se resolve sozinho: falta login/certificado/parâmetro ou o órgão não é atendido. Repetir só gasta. */
export const falhaPermanente = (erro?: string | null) =>
  /par[aâ]metros? obrigat|login_cpf|pkcs12|certificado|n[aã]o (é |e )?suportad|n[aã]o atendid|sem UF|sem munic|n[aã]o est[aá] dispon[ií]vel uma consulta|par[aâ]metro\(s\) inv[aá]lido/i.test(erro ?? "");

/**
 * Traduz a resposta do fornecedor quando a certidão não saiu: o que aconteceu e o que fazer,
 * em português simples. O texto técnico original continua disponível no card ("detalhe técnico").
 */
export type MotivoFalha = { rotulo: string; cls: string; oQue: string; fazer: string };
export function explicarFalha(tipo: string, erro?: string | null): MotivoFalha {
  const e = erro ?? "";
  if (/indispon[ií]vel|pausada|instabilidade|timeout|tempo esgotado|fora do ar|HTTP 5\d\d/i.test(e))
    return {
      rotulo: "Site do órgão fora do ar", cls: "bg-slate-200 text-slate-700",
      oQue: "O site do governo não respondeu na hora da consulta. Não é problema da empresa.",
      fazer: "Clique em \"Tentar de novo\" mais tarde, ou emita agora no site oficial e envie o PDF.",
    };
  if (tipo === "FEDERAL" && /insuficientes|dados est[aã]o incompletos|n[aã]o (foi|é) poss[ií]vel emitir/i.test(e))
    return {
      rotulo: "Receita não emitiu", cls: "bg-red-100 text-red-800",
      oQue: "A Receita e a PGFN responderam que não emitem a certidão pela internet para este CNPJ. Isso costuma indicar pendência ou cadastro irregular (ex.: empresa inapta, declaração em atraso).",
      fazer: "Peça ao contador para ver o motivo no e-CAC (Situação Fiscal) e regularizar. Depois, emita de novo.",
    };
  if (/munic[ií]pio|n[aã]o est[aá] dispon[ií]vel|n[aã]o atendid|n[aã]o (é |e )?suportad/i.test(e))
    return {
      rotulo: "Sem emissão automática", cls: "bg-amber-100 text-amber-800",
      oQue: tipo === "MUNICIPAL" ? "A prefeitura desta cidade não tem emissão pelo fornecedor automático." : "Este órgão não tem emissão pelo fornecedor automático.",
      fazer: "Emita no site oficial (link abaixo) e envie o PDF: o sistema lê situação e validade sozinho.",
    };
  if (erroPedeLogin(e))
    return {
      rotulo: "Emissão manual", cls: "bg-amber-100 text-amber-800",
      oQue: "O site exige login gov.br ou certificado digital da empresa.",
      fazer: "Emita no site oficial com o gov.br do responsável e envie o PDF.",
    };
  return {
    rotulo: "Não saiu", cls: "bg-amber-100 text-amber-800",
    oQue: "A consulta automática não trouxe a certidão.",
    fazer: "Clique em \"Tentar de novo\" mais tarde, ou emita no site oficial e envie o PDF.",
  };
}
