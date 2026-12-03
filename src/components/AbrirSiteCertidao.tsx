"use client";
import { useState } from "react";

/**
 * Abre o site oficial e copia o CNPJ só com números (campos de órgão costumam ter limite de 14 dígitos
 * e cortam o CNPJ com pontos e barra). O botão "Copiar CNPJ" fica para usar de novo depois do login,
 * já que digitar CPF e senha no gov.br costuma trocar o que estava copiado.
 */
export function AbrirSiteCertidao({ link, cnpj, destaque = false }: { link: string; cnpj: string; destaque?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const numeros = cnpj.replace(/\D/g, "");
  const copiar = () => {
    navigator.clipboard?.writeText(numeros).then(
      () => { setCopiado(true); setTimeout(() => setCopiado(false), 4000); },
      () => setCopiado(false),
    );
  };
  if (destaque)
    return (
      <div className="mt-2 space-y-2">
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          onClick={copiar}
          className="block rounded-lg bg-amber-500 px-3 py-2 text-center text-sm font-semibold text-white hover:bg-amber-600"
        >
          Emissão manual obrigatória
          <span className="block text-xs font-normal">abre o site oficial</span>
        </a>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2">
          <span className="text-sm">
            CNPJ: <b className="select-all font-mono">{numeros}</b>
          </span>
          <button type="button" onClick={copiar} className="rounded bg-slate-800 px-2 py-1 text-xs font-semibold text-white hover:bg-slate-700">
            {copiado ? "Copiado ✓" : "Copiar CNPJ"}
          </button>
        </div>
      </div>
    );
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={copiar}
      className="mt-1 block text-xs text-teal-800 underline"
    >
      {copiado ? `CNPJ ${numeros} copiado, é só colar no site` : "emitir no site oficial"}
    </a>
  );
}
