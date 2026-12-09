"use client";
import { useActionState, useRef } from "react";
import type { TipoCertidao } from "@prisma/client";
import { enviarPrintCertidao, type RespostaPdf } from "@/app/actions/certidoes";

/** "Enviar print": escolhe a imagem e já envia; o sistema lê o texto do print e atualiza a certidão. */
export function EnviarPrintCertidao({ empresaId, tipo }: { empresaId: string; tipo: TipoCertidao }) {
  const [res, acao, enviando] = useActionState<RespostaPdf, FormData>(enviarPrintCertidao.bind(null, empresaId, tipo), null);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={acao} className="mt-1">
      <label className={`block cursor-pointer text-xs underline ${enviando ? "text-slate-400" : "text-teal-800"}`}>
        {enviando ? "lendo o print..." : "enviar print"}
        <input
          type="file"
          name="print"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={enviando}
          onChange={(e) => e.currentTarget.files?.length && form.current?.requestSubmit()}
        />
      </label>
      {res?.msg && <p role="status" className={`mt-1 text-xs ${res.ok ? "text-teal-800" : "text-red-700"}`}>{res.msg}</p>}
    </form>
  );
}
