// Contrato único para qualquer fornecedor de consulta (Infosimples, Direct Data, Serasa...).
// Trocar de fornecedor = criar um novo arquivo que implemente estas interfaces.
import type { SituacaoCertidao, TipoCertidao } from "@prisma/client";

export interface SocioQSA {
  nome: string;
  documento?: string; // CPF mascarado na Receita (***123456**)
  qualificacao?: string;
  dataEntrada?: string;
}

export interface DadosCNPJ {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  situacaoCadastral?: string;
  dataAbertura?: string;
  naturezaJuridica?: string;
  porte?: string;
  regimeTributario?: string;
  capitalSocial?: number;
  cnaePrincipal?: string;
  cnaesSecundarios?: { codigo: string; descricao: string }[];
  email?: string;
  telefone?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  qsa: SocioQSA[];
  bruto: unknown;
}

export interface Pendencia {
  tipo: string; // NEGATIVACAO | PROTESTO | ACAO_JUDICIAL | FALENCIA | CHEQUE
  credor?: string;
  valor?: number;
  data?: string;
  detalhe?: string;
}

export interface ResultadoCredito {
  situacao: "LIMPO" | "RESTRICAO";
  score?: number;
  faixa?: string; // texto do bureau (ex.: baixo risco de inadimplência)
  pendencias: Pendencia[];
  protestos: number;
  valorTotal?: number;
  bruto: unknown;
}

export interface ResultadoConsulta<T> {
  ok: boolean;
  provedor: string;
  custo: number;
  dados?: T;
  erro?: string;
}

export interface ProvedorCNPJ {
  nome: string;
  consultarCNPJ(cnpj: string): Promise<ResultadoConsulta<DadosCNPJ>>;
}

export interface ProvedorCredito {
  nome: string;
  consultarCPF(cpf: string): Promise<ResultadoConsulta<ResultadoCredito>>;
  consultarCNPJ(cnpj: string): Promise<ResultadoConsulta<ResultadoCredito>>;
}

/** O que o provedor de certidões precisa saber da empresa. */
export interface AlvoCertidao {
  cnpj: string;
  uf?: string | null;
  municipio?: string | null;
  inscricaoEstadual?: string | null;
  inscricaoMunicipal?: string | null;
}

export interface DadosCertidao {
  situacao: SituacaoCertidao;
  emitidaEm: Date;
  validade?: Date | null;
  codigo?: string | null;
  arquivoUrl?: string | null;
  mensagem?: string | null;
  bruto: unknown;
}

export interface ProvedorCertidoes {
  nome: string;
  /** Tipos que este provedor sabe emitir. */
  tipos: TipoCertidao[];
  emitir(tipo: TipoCertidao, alvo: AlvoCertidao): Promise<ResultadoConsulta<DadosCertidao>>;
}
