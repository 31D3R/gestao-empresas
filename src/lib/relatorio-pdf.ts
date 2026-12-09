import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { db } from "./db";
import { saudeEmpresa, type ItemSaude } from "./saude";
import { TIPOS_CERTIDAO, ESTILO_STATUS, statusCertidao, ultimasPorTipo, explicarFalha, SITUACOES } from "./certidoes";
import { brl, dataBR, dataHoraBR, formatarCNPJ } from "./documentos";
import type { ResultadoCredito } from "./consultas";
import { lerDivida, resumoDebito, reais } from "./divida";

/**
 * Relatório da empresa em PDF: o que as consultas trouxeram (Receita, crédito, certidões, sócios) e a saúde.
 * Gerado na hora, sempre com os dados mais recentes do banco: ao fim de cada consulta o PDF já sai atualizado.
 * Fonte padrão do PDF (Helvetica, codificação WinAnsi): cobre os acentos do português; o resto é trocado.
 */

const ROTULO_PENDENCIA: Record<string, string> = {
  NEGATIVACAO: "Negativação", PEFIN: "Negativação", PROTESTO: "Protesto", ACAO_JUDICIAL: "Ação judicial", FALENCIA: "Falência/recuperação", CHEQUE: "Cheque sem fundo",
};

/** CPF mascarado: o relatório pode ser enviado a banco ou contador (LGPD: mostrar só o necessário). */
const cpfMascarado = (cpf: string) => (cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : "***");

/** Troca o que a fonte padrão não desenha (emoji, símbolos fora do WinAnsi). */
function limpar(t: string) {
  return t
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ•€]/g, "");
}

const COR = {
  texto: rgb(0.12, 0.16, 0.2), suave: rgb(0.42, 0.46, 0.52), linha: rgb(0.86, 0.88, 0.9), marca: rgb(0.06, 0.4, 0.38),
  ok: rgb(0.06, 0.45, 0.38), alerta: rgb(0.7, 0.42, 0.02), erro: rgb(0.72, 0.13, 0.13),
};

class Folha {
  doc: PDFDocument; reg: PDFFont; neg: PDFFont; pag!: PDFPage; y = 0;
  readonly m = 48; readonly w = 595.28; readonly h = 841.89;
  constructor(doc: PDFDocument, reg: PDFFont, neg: PDFFont, private rodape: string) {
    this.doc = doc; this.reg = reg; this.neg = neg; this.nova();
  }
  nova() { this.pag = this.doc.addPage([this.w, this.h]); this.y = this.h - this.m; }
  espaco(alt: number) { if (this.y - alt < this.m + 24) this.nova(); }
  quebrar(t: string, f: PDFFont, tam: number, larg: number) {
    const linhas: string[] = [];
    for (const par of limpar(t).split("\n")) {
      let atual = "";
      for (const palavra of par.split(/\s+/)) {
        const tenta = atual ? `${atual} ${palavra}` : palavra;
        if (f.widthOfTextAtSize(tenta, tam) <= larg) { atual = tenta; continue; }
        if (atual) linhas.push(atual);
        // Palavra maior que a linha (URL, código): corta no meio
        let p = palavra;
        while (f.widthOfTextAtSize(p, tam) > larg) {
          let i = p.length; while (i > 1 && f.widthOfTextAtSize(p.slice(0, i), tam) > larg) i--;
          linhas.push(p.slice(0, i)); p = p.slice(i);
        }
        atual = p;
      }
      linhas.push(atual);
    }
    return linhas;
  }
  texto(t: string, o: { tam?: number; neg?: boolean; cor?: RGB; x?: number; larg?: number; apos?: number } = {}) {
    const tam = o.tam ?? 10, f = o.neg ? this.neg : this.reg, x = o.x ?? this.m, larg = o.larg ?? this.w - this.m - x;
    for (const l of this.quebrar(t, f, tam, larg)) {
      this.espaco(tam + 3);
      this.pag.drawText(l, { x, y: this.y - tam, size: tam, font: f, color: o.cor ?? COR.texto });
      this.y -= tam + 3;
    }
    this.y -= o.apos ?? 2;
  }
  titulo(t: string) {
    this.espaco(40); this.y -= 10;
    this.pag.drawText(limpar(t), { x: this.m, y: this.y - 13, size: 13, font: this.neg, color: COR.marca });
    this.y -= 19;
    this.pag.drawLine({ start: { x: this.m, y: this.y }, end: { x: this.w - this.m, y: this.y }, thickness: 0.8, color: COR.linha });
    this.y -= 8;
  }
  campo(rotulo: string, valor: string) {
    const r = limpar(`${rotulo}: `);
    const lr = this.neg.widthOfTextAtSize(r, 10);
    this.espaco(13);
    this.pag.drawText(r, { x: this.m, y: this.y - 10, size: 10, font: this.neg, color: COR.texto });
    const linhas = this.quebrar(valor || "-", this.reg, 10, this.w - 2 * this.m - lr);
    linhas.forEach((l, i) => {
      if (i) { this.espaco(13); }
      this.pag.drawText(l, { x: this.m + lr, y: this.y - 10, size: 10, font: this.reg, color: COR.texto });
      this.y -= 13;
    });
    this.y -= 1;
  }
  /** Linha com selo colorido à esquerda (OK, Problema...). */
  selo(rotulo: string, cor: RGB, x: number) {
    const t = limpar(rotulo), tam = 8, lw = this.neg.widthOfTextAtSize(t, tam) + 8;
    this.pag.drawRectangle({ x, y: this.y - 11, width: lw, height: 12, color: cor, opacity: 0.12, borderColor: cor, borderWidth: 0.6, borderOpacity: 0.5 });
    this.pag.drawText(t, { x: x + 4, y: this.y - 8.5, size: tam, font: this.neg, color: cor });
    return lw;
  }
  numerar() {
    const pags = this.doc.getPages();
    pags.forEach((p, i) => {
      p.drawText(limpar(this.rodape), { x: this.m, y: 24, size: 7.5, font: this.reg, color: COR.suave });
      const n = `Página ${i + 1} de ${pags.length}`;
      p.drawText(limpar(n), { x: this.w - this.m - this.reg.widthOfTextAtSize(limpar(n), 7.5), y: 24, size: 7.5, font: this.reg, color: COR.suave });
    });
  }
}

function seloSaude(i: ItemSaude): [string, RGB] {
  if (i.semDados) return ["Sem dados", COR.suave];
  if (i.pontos >= i.max) return ["OK", COR.ok];
  if (i.pontos > 0) return ["Parcial", COR.alerta];
  return ["Problema", COR.erro];
}

export async function relatorioEmpresaPDF(empresaId: string, geradoPor: string) {
  const e = await db.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    include: { certidoes: true, socios: { include: { socio: true } } },
  });
  const [saude, consultas, ultCredito, ultimaConsulta, ultDivida] = await Promise.all([
    saudeEmpresa(empresaId),
    // Só certidões: histórico de outros tipos não pode empurrar a última tentativa de certidão para fora da lista
    db.consulta.findMany({
      where: { empresaId, tipo: { in: TIPOS_CERTIDAO.map((t) => `CERTIDAO_${t.tipo}` as const) } },
      orderBy: { criadoEm: "desc" }, distinct: ["tipo"], select: { tipo: true, sucesso: true, erro: true, criadoEm: true },
    }),
    db.consulta.findFirst({ where: { empresaId, tipo: "CNPJ_CREDITO", sucesso: true }, orderBy: { criadoEm: "desc" } }),
    db.consulta.findFirst({ where: { empresaId }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }),
    db.consulta.findFirst({ where: { empresaId, tipo: "DIVIDA_ATIVA_UNIAO", sucesso: true }, orderBy: { criadoEm: "desc" }, select: { resposta: true } }),
  ]);
  const agora = new Date();
  const doc = await PDFDocument.create();
  doc.setTitle(limpar(`Relatório - ${e.razaoSocial}`));
  doc.setCreator("Gestão de Empresas");
  doc.setCreationDate(agora);
  const f = new Folha(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
    `${e.razaoSocial} · ${formatarCNPJ(e.cnpj)} · gerado em ${dataHoraBR(agora)}`);

  // Cabeçalho
  f.texto("Relatório da empresa", { tam: 9, cor: COR.suave, apos: 0 });
  f.texto(e.nomeFantasia || e.razaoSocial, { tam: 18, neg: true, apos: 0 });
  f.texto(`${e.razaoSocial} · CNPJ ${formatarCNPJ(e.cnpj)}`, { tam: 10, cor: COR.suave, apos: 0 });
  const ultima = ultimaConsulta?.criadoEm;
  f.texto(`Gerado em ${dataHoraBR(agora)} por ${geradoPor}${ultima ? ` · última consulta em ${dataHoraBR(ultima)}` : ""}`, { tam: 8.5, cor: COR.suave, apos: 6 });

  // Saúde
  f.titulo("Saúde da empresa");
  const corFaixa = saude.faixa === "Saudável" ? COR.ok : saude.faixa === "Atenção" ? COR.alerta : COR.erro;
  f.espaco(30);
  f.pag.drawText(String(saude.score), { x: f.m, y: f.y - 24, size: 26, font: f.neg, color: corFaixa });
  const ls = f.neg.widthOfTextAtSize(String(saude.score), 26);
  f.pag.drawText(limpar(`/100 · ${saude.faixa}`), { x: f.m + ls + 4, y: f.y - 24, size: 12, font: f.neg, color: corFaixa });
  f.y -= 32;
  f.texto("Saudável: 75 ou mais e tudo regular · Atenção: 50 ou mais, sem estar tudo regular · Crítica: abaixo de 50", { tam: 8, cor: COR.suave, apos: 6 });
  for (const i of saude.itens) {
    const [rot, cor] = seloSaude(i);
    f.espaco(30);
    f.selo(rot, cor, f.m);
    const pts = `${i.pontos} de ${i.max} pts`;
    f.pag.drawText(limpar(i.nome), { x: f.m + 62, y: f.y - 9.5, size: 10, font: f.neg, color: COR.texto });
    f.pag.drawText(pts, { x: f.w - f.m - f.reg.widthOfTextAtSize(pts, 9), y: f.y - 9.5, size: 9, font: f.reg, color: COR.suave });
    f.y -= 14;
    f.texto(i.motivo, { tam: 8.5, cor: COR.suave, x: f.m + 62, apos: 4 });
  }
  if (saude.dicas.length) {
    f.y -= 4;
    f.texto("O que fazer agora", { tam: 11, neg: true, apos: 2 });
    saude.dicas.forEach((d, n) => f.texto(`${n + 1}. ${d}`, { tam: 9.5, x: f.m + 6, apos: 2 }));
  }

  // Receita
  f.titulo("Receita Federal");
  const cnaes = (e.cnaesSecundarios as { codigo: string; descricao: string }[] | null) ?? [];
  f.campo("Situação cadastral", e.situacaoCadastral ?? "não consultada");
  f.campo("Abertura", dataBR(e.dataAbertura));
  f.campo("Natureza jurídica", e.naturezaJuridica ?? "-");
  f.campo("Porte", e.porte ?? "-");
  f.campo("Regime tributário", e.regimeTributario ?? "-");
  f.campo("Capital social", e.capitalSocial ? brl(e.capitalSocial) : "-");
  f.campo("CNAE principal", e.cnaePrincipal ?? "-");
  if (cnaes.length) f.campo(`CNAEs secundários (${cnaes.length})`, cnaes.map((c) => `${c.codigo} - ${c.descricao}`).join("; "));
  f.campo("Endereço", [e.logradouro, e.numero, e.complemento, e.bairro, e.municipio, e.uf].filter(Boolean).join(", ") || "-");
  f.texto(`Atualizado em ${dataBR(e.receitaAtualizadaEm)}`, { tam: 8, cor: COR.suave });

  // Crédito
  f.titulo("Crédito do CNPJ");
  const sit = e.situacaoCredito === "LIMPO" ? "Limpo (sem negativação ou protesto)" : e.situacaoCredito === "RESTRICAO" ? "Com restrição" : "Não consultado";
  f.campo("Situação", sit);
  if (e.scoreCredito != null) f.campo("Score", `${e.scoreCredito} de 1000`);
  const r = ultCredito?.resposta as ResultadoCredito | null | undefined;
  if (r?.faixa) f.campo("Faixa do score", r.faixa);
  if (r?.valorTotal) f.campo("Total em pendências", brl(r.valorTotal));
  if (r?.pendencias?.length) for (const p of r.pendencias)
    f.texto(`• ${ROTULO_PENDENCIA[p.tipo] ?? p.tipo}${p.credor ? ` · ${p.credor}` : ""}${p.valor ? ` · ${brl(p.valor)}` : ""}${p.data ? ` · ${dataBR(p.data)}` : ""}${p.detalhe ? ` (${p.detalhe})` : ""}`, { tam: 9, x: f.m + 6 });
  f.texto(e.creditoAtualizadoEm ? `Última consulta em ${dataHoraBR(e.creditoAtualizadoEm)}` : "Ainda não consultado.", { tam: 8, cor: COR.suave });

  // Dívida ativa da União
  f.titulo("Dívida ativa da União (PGFN)");
  const dv = lerDivida(ultDivida?.resposta);
  if (!dv) f.texto("Ainda não consultada.", { tam: 9.5, cor: COR.suave });
  else if (!dv.consta) f.texto("Nada consta: o CNPJ não está na lista de devedores da União.", { tam: 9.5, cor: COR.ok });
  else {
    f.campo("Total em dívida ativa", reais(dv.total));
    f.campo("Tributária", reais(dv.tributario));
    f.campo("Não tributária", reais(dv.naoTributario));
    for (const n of dv.naturezas) {
      f.texto(`• ${n.descricao}: ${reais(n.total)}`, { tam: 9.5, neg: true, x: f.m + 6 });
      for (const d of n.debitos) f.texto(resumoDebito(d), { tam: 8.5, x: f.m + 16, cor: COR.suave });
    }
  }
  if (e.dividaAtivaEm) f.texto(`Última consulta em ${dataHoraBR(e.dividaAtivaEm)}`, { tam: 8, cor: COR.suave });

  // Certidões
  f.titulo("Certidões negativas");
  const ult = ultimasPorTipo(e.certidoes);
  for (const t of TIPOS_CERTIDAO) {
    const c = ult.get(t.tipo);
    const st = statusCertidao(c);
    const tent = consultas.find((x) => x.tipo === `CERTIDAO_${t.tipo}`);
    const falhou = tent && !tent.sucesso && (!c || tent.criadoEm > c.emitidaEm) && st !== "OK" ? tent : null;
    const motivo = falhou ? explicarFalha(t.tipo, falhou.erro) : null;
    const cor = st === "OK" ? COR.ok : st === "VENCENDO" || (motivo && !c) ? COR.alerta : st === "FALTANDO" ? COR.suave : COR.erro;
    f.espaco(30);
    const lw = f.selo(motivo && !c ? motivo.rotulo : ESTILO_STATUS[st].rotulo, cor, f.m);
    f.pag.drawText(limpar(t.nome), { x: f.m + lw + 8, y: f.y - 9.5, size: 10, font: f.neg, color: COR.texto });
    f.y -= 15;
    if (c) f.texto(`${SITUACOES.find((s) => s.valor === c.situacao)?.rotulo ?? c.situacao} · emitida em ${dataBR(c.emitidaEm)}${c.validade ? ` · válida até ${dataBR(c.validade)}` : ""}${c.codigo ? ` · código ${c.codigo}` : ""} · ${c.provedor ? "lida automaticamente no site do órgão" : "registrada pela equipe"}`, { tam: 9, x: f.m + 6 });
    if (c?.mensagem && st !== "OK") f.texto(c.mensagem, { tam: 9, x: f.m + 6, cor: COR.erro });
    if (falhou && motivo) {
      f.texto(`O que houve: ${motivo.oQue}`, { tam: 9, x: f.m + 6 });
      // Texto da tela fala em botões e links; no papel, troca por instruções que fazem sentido fora do sistema
      const fazer = motivo.fazer.replace(/Clique em "Tentar de novo"/g, 'Use "Tentar de novo" no sistema').replace(/Clique em "Atualizar consultas"/g, 'Use "Atualizar consultas" no sistema').replace(/ \(link abaixo\)/g, "");
      f.texto(`O que fazer: ${fazer}`, { tam: 9, x: f.m + 6 });
      f.texto(`Erro exato da tentativa de ${dataHoraBR(falhou.criadoEm)}: ${falhou.erro ?? "sem resposta do órgão"}`, { tam: 8.5, x: f.m + 6, cor: COR.suave });
    }
    f.y -= 4;
  }

  // Sócios
  f.titulo("Sócios");
  if (!e.socios.length) f.texto("Nenhum sócio vinculado à empresa.", { tam: 9.5, cor: COR.suave });
  for (const { socio, qualificacao, participacao } of e.socios) {
    const limpo = socio.situacaoCredito === "LIMPO" ? "nome limpo" : socio.situacaoCredito === "RESTRICAO" ? "com restrição" : "CPF não consultado";
    f.texto(`• ${socio.nome} · CPF ${cpfMascarado(socio.cpf)}${qualificacao ? ` · ${qualificacao}` : ""}${participacao ? ` · ${participacao}%` : ""} · ${limpo}${socio.creditoAtualizadoEm ? ` (consulta de ${dataBR(socio.creditoAtualizadoEm)})` : ""}`, { tam: 9.5, x: f.m + 6 });
  }

  f.y -= 8;
  f.texto("As consultas são feitas só quando a equipe pede (não há monitoramento automático). Os dados valem para a data de cada consulta indicada acima. CPFs aparecem mascarados.", { tam: 8, cor: COR.suave });

  f.numerar();
  return { bytes: await doc.save(), nome: `relatorio-${e.cnpj}-${agora.toISOString().slice(0, 10)}.pdf` };
}
