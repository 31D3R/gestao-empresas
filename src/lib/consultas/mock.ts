import type { ProvedorCNPJ, ProvedorCredito, ResultadoConsulta, ResultadoCredito } from "./tipos";

// Provedor de teste: não gasta crédito. Usado em desenvolvimento e demonstrações.
export const mockCNPJ: ProvedorCNPJ = {
  nome: "mock",
  async consultarCNPJ(cnpj) {
    await esperar();
    return {
      ok: true,
      provedor: "mock",
      custo: 0,
      dados: {
        cnpj,
        razaoSocial: "EMPRESA DEMONSTRACAO LTDA",
        nomeFantasia: "Demonstração",
        situacaoCadastral: "ATIVA",
        dataAbertura: "2020-03-15",
        naturezaJuridica: "206-2 - Sociedade Empresária Limitada",
        porte: "MICRO EMPRESA",
        regimeTributario: "Simples Nacional",
        capitalSocial: 50000,
        cnaePrincipal: "7319002 - Promoção de vendas",
        cnaesSecundarios: [{ codigo: "7311400", descricao: "Agências de publicidade" }],
        email: "contato@demonstracao.com.br",
        telefone: "1133334444",
        cep: "01310100",
        logradouro: "AVENIDA PAULISTA",
        numero: "1000",
        bairro: "BELA VISTA",
        municipio: "SAO PAULO",
        uf: "SP",
        qsa: [{ nome: "FULANO DE TAL", qualificacao: "Sócio-Administrador", dataEntrada: "2020-03-15" }],
        bruto: { mock: true },
      },
    };
  },
};

// Só para teste local da tela de "carregando": simula a demora da Receita e do bureau
async function esperar() {
  const atraso = Number(process.env.MOCK_ATRASO_MS ?? 0);
  if (atraso > 0) await new Promise((r) => setTimeout(r, atraso));
}

async function creditoFalso(doc: string): Promise<ResultadoConsulta<ResultadoCredito>> {
  await esperar();
  const restricao = doc.endsWith("0");
  return {
    ok: true,
    provedor: "mock",
    custo: 0,
    dados: {
      situacao: restricao ? "RESTRICAO" : "LIMPO",
      score: restricao ? 380 : 780,
      faixa: restricao ? "Alto risco (DEMONSTRAÇÃO)" : "Baixo risco (DEMONSTRAÇÃO)",
      protestos: restricao ? 1 : 0,
      pendencias: restricao ? [{ tipo: "NEGATIVACAO", credor: "BANCO EXEMPLO (DEMONSTRAÇÃO)", valor: 1250.9, data: "2025-08-10" }] : [],
      bruto: { mock: true },
    },
  };
}

// Só para testes locais: nunca usar em produção, os resultados são inventados.
export const mockCredito: ProvedorCredito = {
  nome: "mock",
  consultarCadastroCPF: async (cpf) => {
    await esperar();
    if (cpf.endsWith("00")) return { ok: false, provedor: "mock", custo: 0, erro: "CPF não encontrado (DEMONSTRAÇÃO)" };
    return {
      ok: true, provedor: "mock", custo: 0.16,
      dados: { nome: "PESSOA DE DEMONSTRACAO", dataNascimento: "1985-01-01", nomeMae: "MAE DE DEMONSTRACAO", email: "demo@exemplo.com", telefone: "31999990000", cep: "30140071", logradouro: "AV AFONSO PENA", numero: "1000", bairro: "CENTRO", municipio: "BELO HORIZONTE", uf: "MG", bruto: {} },
    };
  },
  consultarCPF: creditoFalso,
  consultarCNPJ: creditoFalso,
};
