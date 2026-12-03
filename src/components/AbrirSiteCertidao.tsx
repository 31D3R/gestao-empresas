"use client";
import { useState } from "react";

/** Copia o CNPJ e abre o site oficial: no celular é só colar e emitir. */
export function AbrirSiteCertidao({ link, cnpj, destaque = false }: { link: string; cnpj: string; destaque?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  if (destaque)
    return (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          navigator.clipboard?.writeText(cnpj).then(() => setCopiado(true), () => {});
        }}
        className="mt-2 block rounded-lg bg-amber-500 px-3 py-2 text-center text-sm font-semibold text-white hover:bg-amber-600"
      >
        Emissão manual obrigatória
        <span className="block text-xs font-normal">{copiado ? "CNPJ copiado: cole no site" : "abre o site oficial e copia o CNPJ"}</span>
      </a>
    );
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        navigator.clipboard?.writeText(cnpj).then(() => setCopiado(true), () => {});
      }}
      className="mt-1 block text-xs text-teal-800 underline"
    >
      {copiado ? "CNPJ copiado, é só colar no site" : "emitir no site oficial"}
    </a>
  );
}
