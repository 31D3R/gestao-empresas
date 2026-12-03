import type { ProvedorCNPJ, ProvedorCertidoes, ProvedorCredito } from "./tipos";
import { fontesGratuitas } from "./gratuitos";
import { mockCNPJ, mockCredito } from "./mock";
import { directData } from "./directdata";
import { infosimples } from "./infosimples";

// Escolha do provedor por variável de ambiente (Vercel > Settings > Environment Variables).
// Sem chave configurada, a consulta paga NÃO roda e a tela explica o que falta.
// O provedor "mock" (dados inventados) só é usado se for pedido explicitamente.

export function provedorCNPJ(): ProvedorCNPJ {
  return process.env.CNPJ_PROVIDER === "mock" ? mockCNPJ : fontesGratuitas; // BrasilAPI, CNPJ.ws, ReceitaWS
}

export function provedorCredito(): ProvedorCredito | null {
  const p = process.env.CREDITO_PROVIDER || (process.env.DIRECTD_TOKEN ? "directdata" : "");
  if (p === "directdata") return directData;
  if (p === "mock") return mockCredito;
  return null;
}

export function provedorCertidoes(): ProvedorCertidoes | null {
  const p = process.env.CERTIDAO_PROVIDER || (process.env.INFOSIMPLES_TOKEN ? "infosimples" : "");
  if (p === "infosimples") return infosimples;
  return null;
}

/** Para a tela mostrar o que está ligado, sem expor chave nenhuma. */
export function statusProvedores() {
  return { credito: provedorCredito()?.nome ?? null, certidoes: provedorCertidoes()?.nome ?? null };
}

export * from "./tipos";
