"use client";
import { useState } from "react";

/** Copia o CNPJ e abre o site oficial: no celular é só colar e emitir. */
export function AbrirSiteCertidao({ link, cnpj }: { link: string; cnpj: string }) {
  const [copiado, setCopiado] = useState(false);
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
