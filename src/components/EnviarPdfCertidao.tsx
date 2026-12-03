"use client";
import { useActionState, useRef } from "react";
import type { TipoCertidao } from "@prisma/client";
import { enviarPdfCertidao, type RespostaPdf } from "@/app/actions/certidoes";

/** "Enviar PDF": escolhe o arquivo e já envia; o sistema lê e atualiza a certidão. */
export function EnviarPdfCertidao({ empresaId, tipo, destaque = false }: { empresaId: string; tipo: TipoCertidao; destaque?: boolean }) {
  const [res, acao, enviando] = useActionState<RespostaPdf, FormData>(enviarPdfCertidao.bind(null, empresaId, tipo), null);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={acao} className="mt-1">
      <label className={destaque
        ? `block cursor-pointer rounded-lg border-2 border-amber-500 px-3 py-1.5 text-center text-sm font-semibold ${enviando ? "text-slate-400" : "text-amber-700 hover:bg-amber-50"}`
        : `block cursor-pointer text-xs underline ${enviando ? "text-slate-400" : "text-teal-800"}`}>
        {enviando ? "lendo o PDF..." : destaque ? "Enviar o PDF baixado" : "enviar PDF"}
        <input
          type="file"
          name="pdf"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={enviando}
          onChange={(e) => e.currentTarget.files?.length && form.current?.requestSubmit()}
        />
      </label>
      {res?.msg && <p role="status" className={`mt-1 text-xs ${res.ok ? "text-teal-800" : "text-red-700"}`}>{res.msg}</p>}
    </form>
  );
}
