"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Logo após o cadastro: as consultas rodam no servidor e a página se atualiza sozinha por 2 minutos. */
export function AvisoConsultando() {
  const router = useRouter();
  const [rodadas, setRodadas] = useState(0);
  const fim = rodadas >= 8;
  useEffect(() => {
    if (fim) return;
    const t = setTimeout(() => {
      router.refresh();
      setRodadas((n) => n + 1);
    }, 15000);
    return () => clearTimeout(t);
  }, [rodadas, fim, router]);
  return (
    <p role="status" className="card border-teal-200 bg-teal-50 text-sm text-teal-900">
      {fim
        ? "Consultas automáticas concluídas. O que faltar aparece no quadro de cada item."
        : "Consultando certidões e crédito do CNPJ automaticamente. A página se atualiza sozinha; leva 1 a 2 minutos."}
    </p>
  );
}
