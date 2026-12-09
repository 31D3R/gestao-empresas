import type { Certidao } from "@prisma/client";
import { dataBR, dataHoraBR } from "@/lib/documentos";
import { TIPOS_CERTIDAO, SITUACOES, statusCertidao, ESTILO_STATUS, ultimasPorTipo, linkEmissao, exigeGovBr, erroPedeLogin, explicarFalha, falhaPermanente, travadaPelaEquipe } from "@/lib/certidoes";
import { formatarCNPJ } from "@/lib/documentos";
import { AbrirSiteCertidao } from "./AbrirSiteCertidao";
import { EnviarPdfCertidao } from "./EnviarPdfCertidao";
import { EnviarPrintCertidao } from "./EnviarPrintCertidao";
import { Carregando } from "./Carregando";
import { TentarCertidoes } from "./TentarCertidoes";
import { registrarCertidao } from "@/app/actions/certidoes";

export function Certidoes({ empresaId, cnpj, uf, municipio, certidoes, carregando = [], falhas = {}, automatico = false }: {
  empresaId: string; cnpj: string; uf?: string | null; municipio?: string | null; certidoes: Certidao[];
  /** Fornecedor de certidões ligado (habilita "Tentar de novo"). */
  automatico?: boolean;
  /** Tipos esperando resposta do órgão agora. */
  carregando?: string[];
  /** Última tentativa automática que falhou, por tipo (só quando é mais nova que a última certidão). */
  falhas?: Record<string, { erro: string; em: Date }>;
}) {
  const ultimas = ultimasPorTipo(certidoes);
  const hoje = new Date().toISOString().slice(0, 10);
  const ocupado = carregando.length > 0;
  // Pode tentar de novo pelo fornecedor: não está em dia, não exige gov.br e a última falha não é das que nunca resolvem
  const podeTentar = (tipo: (typeof TIPOS_CERTIDAO)[number]["tipo"]) => {
    if (!automatico || carregando.includes(tipo) || statusCertidao(ultimas.get(tipo)) === "OK" || exigeGovBr(tipo, uf ?? null) || travadaPelaEquipe(ultimas.get(tipo))) return false;
    const erro = falhas[tipo]?.erro;
    return !(tipo === "ESTADUAL" && erroPedeLogin(erro)) && !falhaPermanente(erro);
  };
  const faltam = TIPOS_CERTIDAO.map((t) => t.tipo).filter(podeTentar);
  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">Certidões negativas</h2>
          {automatico && <p className="text-xs text-slate-500">As que não saíram podem ser tentadas de novo uma a uma ou todas juntas. A tela atualiza sozinha quando o órgão responde.</p>}
        </div>
        {faltam.length > 1 && <TentarCertidoes empresaId={empresaId} tipos={faltam} rotulo={`Tentar de novo as que faltam (${faltam.length})`} ocupado={ocupado} destaque />}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {TIPOS_CERTIDAO.map((t) => {
          const c = ultimas.get(t.tipo);
          const st = ESTILO_STATUS[statusCertidao(c)];
          const link = linkEmissao(t.tipo, uf, municipio);
          // Estadual que só sai com gov.br (MG sempre; outros estados quando o fornecedor pede login): guia a emissão manual
          const manual = statusCertidao(c) !== "OK" && (exigeGovBr(t.tipo, uf ?? null) || (t.tipo === "ESTADUAL" && erroPedeLogin(falhas[t.tipo]?.erro)));
          const mg = uf?.trim().toUpperCase() === "MG";
          const f0 = falhas[t.tipo];
          // Falha mais antiga que a certidão registrada (ex.: PDF ou print enviado depois) não aparece
          const f = !manual && statusCertidao(c) !== "OK" && f0 && (!c || f0.em > c.criadoEm) ? f0 : undefined;
          const motivo = f ? explicarFalha(t.tipo, f.erro) : null;
          return (
            <div key={t.tipo} className="rounded-lg border border-slate-200 p-3 text-sm">
              <p className="font-medium">{t.nome}</p>
              {carregando.includes(t.tipo) ? (
                <p className="mt-1"><Carregando /></p>
              ) : motivo && !c ? (
                <span className={`tag mt-1 ${motivo.cls}`}>{motivo.rotulo}</span>
              ) : (
                <span className={`tag mt-1 ${st.cls}`}>{st.rotulo}</span>
              )}
              {!carregando.includes(t.tipo) && f && motivo && (
                <div className="mt-2 space-y-1 text-xs">
                  {c && <p className="font-medium text-slate-700">Nova consulta: {motivo.rotulo.toLowerCase()}</p>}
                  <p className="text-slate-700"><b>O que houve:</b> {motivo.oQue}</p>
                  <p className="text-slate-700"><b>O que fazer:</b> {motivo.fazer}</p>
                  <div className="rounded border border-slate-200 bg-slate-50 p-2 text-slate-700">
                    <p className="font-medium">Erro exato da tentativa de {dataHoraBR(f.em)}:</p>
                    <p className="mt-0.5 break-words">{f.erro}</p>
                  </div>
                </div>
              )}
              {c && <p className="mt-1 text-xs text-slate-500">Emitida {dataBR(c.emitidaEm)}{c.validade ? ` · válida até ${dataBR(c.validade)}` : ""}</p>}
              {c && <p className="text-xs text-slate-500">{c.provedor ? "Lida automaticamente no site do órgão" : "Registrada pela equipe"}</p>}
              {automatico && travadaPelaEquipe(c) && <p className="text-xs text-slate-500">Enviada pela equipe: a consulta automática não mexe nesta certidão até ela vencer.</p>}
              {c?.mensagem?.startsWith("Lida do print") && <p className="text-xs text-amber-700">Lida de um print: não é o documento oficial. Banco e licitação pedem o PDF.</p>}
              {c?.mensagem && st.rotulo !== "Em dia" && !c.mensagem.startsWith("Lida do print") && <p className="mt-1 text-xs text-red-700">{c.mensagem}</p>}
              {c?.arquivoUrl && <a href={c.arquivoUrl} target="_blank" rel="noopener noreferrer" className="block text-xs text-teal-800 underline">ver comprovante</a>}
              {podeTentar(t.tipo) && <TentarCertidoes empresaId={empresaId} tipos={[t.tipo]} rotulo={f ? "Tentar de novo" : "Emitir agora"} ocupado={ocupado} />}
              {manual ? (
                <>
                  {link && <AbrirSiteCertidao link={link} cnpj={formatarCNPJ(cnpj)} destaque />}
                  <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-xs text-slate-700">
                    <li>{mg ? "Clique no botão laranja: abre o site da Fazenda de MG (cdt.fazenda.mg.gov.br)." : `Clique no botão laranja: abre a busca do site da Sefaz${uf ? ` de ${uf.toUpperCase()}` : ""}. Entre no site oficial do governo (termina em .gov.br).`}</li>
                    <li>Entre com o gov.br (nível prata ou ouro) da pessoa que tem o CNPJ vinculado.</li>
                    <li>Depois do login, clique em &quot;Copiar CNPJ&quot; aqui, cole no site (Ctrl+V) e emita a certidão.</li>
                    <li>Baixe o PDF.</li>
                    <li>Volte aqui e clique em &quot;Enviar o PDF baixado&quot;: o sistema lê situação e validade sozinho.</li>
                  </ol>
                  <EnviarPdfCertidao empresaId={empresaId} tipo={t.tipo} destaque />
                  <EnviarPrintCertidao empresaId={empresaId} tipo={t.tipo} />
                </>
              ) : (
                <>
                  {link && <AbrirSiteCertidao link={link} cnpj={formatarCNPJ(cnpj)} />}
                  <EnviarPdfCertidao empresaId={empresaId} tipo={t.tipo} />
                  <EnviarPrintCertidao empresaId={empresaId} tipo={t.tipo} />
                </>
              )}
            </div>
          );
        })}
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-teal-800">+ Registrar certidão emitida</summary>
        <form action={registrarCertidao.bind(null, empresaId)} className="mt-2 grid gap-2 sm:grid-cols-3">
          <select name="tipo" className="input">{TIPOS_CERTIDAO.map((t) => <option key={t.tipo} value={t.tipo}>{t.nome}</option>)}</select>
          <select name="situacao" className="input">{SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}</select>
          <input name="codigo" placeholder="Código de controle" className="input" />
          <div><label className="label">Emitida em</label><input name="emitidaEm" type="date" defaultValue={hoje} required className="input" /></div>
          <div><label className="label">Válida até</label><input name="validade" type="date" className="input" /></div>
          <div><label className="label">Link do PDF (Drive etc.)</label><input name="arquivoUrl" type="url" className="input" /></div>
          <button className="btn sm:col-span-3 sm:w-fit">Registrar</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">Com o fornecedor ligado, as certidões são emitidas quando você clica em &quot;Atualizar consultas&quot; ou em &quot;Tentar de novo&quot; no quadro da certidão. Não há renovação automática: perto do vencimento, clique de novo. Use este registro manual só se precisar. O mais rápido é &quot;enviar PDF&quot; no quadro da certidão: o sistema lê situação, validade e código do próprio PDF.</p>
      </details>
    </div>
  );
}
