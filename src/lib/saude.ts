import { db } from "./db";
import { resumoFinanceiro } from "./financeiro";
import { TIPOS_CERTIDAO, statusCertidao, ultimasPorTipo } from "./certidoes";

/** `motivo`: por que o item tirou essa nota, em uma linha. `semDados`: o sistema ainda não tem o dado para avaliar. */
export interface ItemSaude { nome: string; pontos: number; max: number; motivo: string; semDados?: boolean; dica?: string }
/** `alertas`: avisos que não entram na nota mas vêm antes de tudo em "O que fazer agora" (ex.: dívida ativa). */
export interface Saude { score: number; faixa: "Saudável" | "Atenção" | "Crítica"; itens: ItemSaude[]; dicas: string[]; alertas: string[] }

const n = (v: unknown) => Number(v ?? 0);
const dec = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const pct = (v: number) => `${Math.round(v * 100)}%`;

/**
 * Score de saúde da empresa (0 a 100) com foco no que bancos e Fisco olham:
 * regularidade, uso de crédito, CPF dos sócios, resultado, reserva e endividamento.
 */
export async function saudeEmpresa(empresaId: string): Promise<Saude> {
  const empresa = await db.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    include: { certidoes: true, socios: { include: { socio: { select: { situacaoCredito: true } } } } },
  });
  const fin = await resumoFinanceiro(empresaId);
  const tres = new Date(); tres.setMonth(tres.getMonth() - 3);
  const hist = await db.lancamento.groupBy({ by: ["tipo"], where: { empresaId, data: { gte: tres } }, _sum: { valor: true } });
  const despMedia = n(hist.find((h) => h.tipo === "DESPESA")?._sum.valor) / 3;
  const recMedia = n(hist.find((h) => h.tipo === "RECEITA")?._sum.valor) / 3;
  const itens: ItemSaude[] = [];

  // 1. Situação cadastral
  const ativa = (empresa.situacaoCadastral ?? "").toUpperCase().startsWith("ATIVA");
  itens.push({ nome: "CNPJ ativo na Receita", pontos: ativa ? 10 : 0, max: 10,
    motivo: empresa.situacaoCadastral ? `Situação na Receita: ${empresa.situacaoCadastral.toUpperCase()}` : "Receita ainda não consultada",
    semDados: !empresa.situacaoCadastral,
    dica: ativa ? undefined : "O CNPJ não está ATIVO na Receita. Regularize com o contador antes de qualquer pedido de crédito." });

  // 2. Certidões
  const ult = ultimasPorTipo(empresa.certidoes);
  const certOk = TIPOS_CERTIDAO.filter((t) => ["OK", "VENCENDO"].includes(statusCertidao(ult.get(t.tipo))));
  const faltam = TIPOS_CERTIDAO.filter((t) => !certOk.includes(t)).map((t) => t.nome.split(" ")[0]);
  itens.push({ nome: "Certidões negativas em dia", pontos: certOk.length * 4, max: 20,
    motivo: `${certOk.length} de ${TIPOS_CERTIDAO.length} em dia${faltam.length ? ` · faltam: ${faltam.join(", ")}` : ""}`,
    dica: faltam.length ? `Emita ou regularize as certidões: ${faltam.join(", ")}. Banco, licitação e fornecedores grandes pedem todas em dia.` : undefined });

  // 3. Crédito do CNPJ no bureau (negativações, protestos)
  const credPJ = empresa.situacaoCredito;
  itens.push({ nome: "CNPJ sem negativação ou protesto", pontos: credPJ === "LIMPO" ? 10 : 0, max: 10,
    motivo: credPJ === "LIMPO" ? "Bureau: nenhuma negativação ou protesto" : credPJ === "RESTRICAO" ? "Bureau encontrou negativação ou protesto" : "Crédito do CNPJ ainda não consultado",
    semDados: credPJ !== "LIMPO" && credPJ !== "RESTRICAO",
    dica: credPJ === "RESTRICAO" ? "O CNPJ tem negativação ou protesto. Quite ou renegocie e peça a baixa antes de pedir crédito: é a primeira coisa que o banco vê."
      : credPJ !== "LIMPO" ? "Consulte o crédito do CNPJ (negativações, protestos e score) em \"Atualizar consultas\"." : undefined });

  // 4. Uso do limite de cartões
  const uso = fin.usoCartoes;
  const ptsUso = !fin.cartoes.length ? 7 : uso <= 0.3 ? 10 : uso <= 0.5 ? 6 : uso <= 0.7 ? 3 : 0;
  itens.push({ nome: "Uso do limite de cartões até 30%", pontos: ptsUso, max: 10,
    motivo: fin.cartoes.length ? `${pct(uso)} do limite usado` : "Nenhum cartão cadastrado (nota neutra)",
    semDados: !fin.cartoes.length,
    dica: uso > 0.3 ? `Os cartões estão com ${Math.round(uso * 100)}% do limite usado. Mantenha abaixo de 30% e pague a fatura inteira: rotativo é o crédito mais caro e derruba o score.`
      : !fin.cartoes.length ? "Ter um cartão PJ usado com moderação e pago em dia ajuda a construir histórico de crédito da empresa." : undefined });

  // 5. CPF dos sócios
  const socios = empresa.socios.map((s) => s.socio.situacaoCredito);
  const restr = socios.filter((s) => s === "RESTRICAO").length;
  const limpos = socios.filter((s) => s === "LIMPO").length;
  const ptsCpf = !socios.length ? 0 : restr ? 0 : Math.round((limpos / socios.length) * 15);
  const naoConsultados = socios.length - limpos - restr;
  itens.push({ nome: "Sócios com nome limpo", pontos: ptsCpf, max: 15,
    motivo: !socios.length ? "Nenhum sócio vinculado à empresa"
      : restr ? `${restr} de ${socios.length} sócio(s) com restrição no CPF`
      : `${limpos} de ${socios.length} com nome limpo${naoConsultados ? ` · ${naoConsultados} ainda não consultado(s)` : ""}`,
    semDados: !socios.length || (!restr && limpos === 0),
    dica: !socios.length ? "Vincule os sócios à empresa." : restr ? "Há sócio com restrição no CPF. O banco analisa o CPF dos sócios junto com o CNPJ: negocie e quite antes de pedir crédito."
      : limpos < socios.length ? "Consulte o CPF dos sócios que faltam: botão \"Consultar nome limpo\" na página de cada sócio." : undefined });

  // 6. Resultado do mês
  const semLancMes = !fin.receitasMes && !fin.despesasMes;
  itens.push({ nome: "Resultado do mês positivo", pontos: fin.resultadoMes >= 0 ? 10 : 0, max: 10,
    motivo: semLancMes ? "Nenhum lançamento neste mês (nota cheia até haver lançamentos)" : `Receitas menos despesas do mês: ${fin.resultadoMes.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
    semDados: semLancMes,
    dica: fin.resultadoMes < 0 ? "O mês está no vermelho. Revise despesas por categoria e não cubra o caixa com cartão ou cheque especial." : undefined });

  // 7. Reserva de caixa
  const meses = despMedia ? fin.saldoTotal / despMedia : fin.saldoTotal > 0 ? 3 : 0;
  const semCaixa = !fin.contas.length && !despMedia;
  itens.push({ nome: "Reserva de caixa (3 meses de despesas)", pontos: meses >= 3 ? 15 : meses >= 1 ? 8 : 0, max: 15,
    motivo: semCaixa ? "Nenhuma conta bancária nem despesa lançada" : `O caixa cobre ${dec(meses)} mês(es) de despesas`,
    semDados: semCaixa,
    dica: semCaixa ? "Cadastre as contas bancárias com o saldo atual e lance as despesas no Financeiro para o sistema medir a reserva de caixa."
      : meses < 3 ? `O caixa cobre ${dec(meses)} mês(es) de despesas. Separe um valor fixo todo mês até chegar a 3 meses: é isso que dá capital de giro sem depender de empréstimo.` : undefined });

  // 8. Comprometimento com parcelas
  const comp = recMedia ? fin.parcelasMensais / recMedia : fin.parcelasMensais ? 1 : 0;
  itens.push({ nome: "Parcelas até 30% da receita", pontos: comp <= 0.3 ? 10 : comp <= 0.5 ? 5 : 0, max: 10,
    motivo: !fin.parcelasMensais ? "Nenhuma parcela de empréstimo cadastrada" : recMedia ? `Parcelas usam ${pct(comp)} da receita média` : "Há parcelas, mas nenhuma receita lançada",
    dica: comp > 0.3 ? `As parcelas de empréstimos consomem ${Math.round(comp * 100)}% da receita média. Evite novas dívidas e tente renegociar taxa ou prazo.` : undefined });

  const score = itens.reduce((s, i) => s + i.pontos, 0);
  const dicas = itens.filter((i) => i.dica).map((i) => i.dica!);
  // Dívida ativa da União não entra na nota (a certidão federal já pesa), mas vira a primeira coisa a resolver
  const divida = n(empresa.dividaAtivaTotal);
  const alertas: string[] = [];
  if (divida > 0) alertas.push(`Há ${divida.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em dívida ativa da União (PGFN). Peça ao contador para parcelar ou negociar no Regularize: sem isso não sai certidão federal negativa nem crédito em banco público.`);
  // Hábitos que o sistema não mede, mas que o banco observa
  dicas.push(
    "Movimente as receitas da empresa na conta PJ e não misture gastos pessoais. Retire dinheiro só como pró-labore ou distribuição de lucros.",
    "Concentre o faturamento em um ou dois bancos: movimentação recorrente é o que libera limite e taxas melhores.",
    "Pague impostos e boletos até o vencimento. Atraso aparece no SCR do Banco Central e pesa em qualquer análise."
  );
  // Sem regularidade fiscal completa a empresa não é "Saudável", mesmo com bom caixa
  const regular = ativa && faltam.length === 0 && credPJ !== "RESTRICAO" && !restr;
  const faixa = score >= 75 && regular ? "Saudável" : score >= 50 ? "Atenção" : "Crítica";
  dicas.unshift(...alertas);
  return { score, faixa, itens, dicas, alertas };
}
