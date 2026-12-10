"use client";
import { useState } from "react";

/** Mostra um texto com botão para copiar. */
export function Copiar({ rotulo, texto }: { rotulo: string; texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className="w-24 shrink-0 text-slate-500">{rotulo}</span>
      <span className="flex-1 whitespace-pre-line break-all font-medium">{texto}</span>
      <button
        type="button"
        className="shrink-0 text-xs text-teal-800 underline"
        onClick={() => navigator.clipboard?.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}
      >
        {ok ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}
