"use client";
import { useActionState } from "react";
import type { TipoCertidao } from "@prisma/client";
import { enviarPrintCertidao, type RespostaPdf } from "@/app/actions/certidoes";

/** "Enviar print": imagem da certidão + situação e validade informadas por quem envia. */
export function EnviarPrintCertidao({ empresaId, tipo }: { empresaId: string; tipo: TipoCertidao }) {
  const [res, acao, enviando] = useActionState<RespostaPdf, FormData>(enviarPrintCertidao.bind(null, empresaId, tipo), null);
  return (
    <details className="mt-1">
      <summary className="cursor-pointer list-none text-xs text-teal-800 underline [&::-webkit-details-marker]:hidden">enviar print</summary>
      <form action={acao} className="mt-1 space-y-1 rounded border border-slate-200 p-2 text-xs">
        <input type="file" name="print" accept="image/png,image/jpeg,image/webp" required disabled={enviando} className="block w-full text-xs" />
        <label className="block">
          Situação no print
          <select name="situacao" required defaultValue="" className="input mt-0.5 py-1 text-xs">
            <option value="" disabled>escolha</option>
            <option value="NEGATIVA">Negativa (sem débitos)</option>
            <option value="POSITIVA_COM_EFEITO_NEGATIVA">Positiva com efeito de negativa</option>
            <option value="POSITIVA">Positiva (com débitos)</option>
          </select>
        </label>
        <label className="block">
          Válida até (se aparecer)
          <input type="date" name="validade" className="input mt-0.5 py-1 text-xs" />
        </label>
        <button disabled={enviando} className="rounded border border-teal-800 px-2 py-1 font-semibold text-teal-800 hover:bg-teal-50 disabled:text-slate-400">
          {enviando ? "enviando..." : "Salvar print"}
        </button>
        <p className="text-slate-500">O sistema não lê imagem: confira a situação. Banco e licitação pedem o PDF oficial.</p>
        {res?.msg && <p role="status" className={res.ok ? "text-teal-800" : "text-red-700"}>{res.msg}</p>}
      </form>
    </details>
  );
}
