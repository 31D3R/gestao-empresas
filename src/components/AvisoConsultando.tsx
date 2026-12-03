"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Logo após o cadastro: as consultas rodam no servidor (até 5 minutos, o limite da função)
 * e a página se atualiza sozinha nesse período. Não afirma que terminou: só para de atualizar.
 */
export function AvisoConsultando() {
  const router = useRouter();
  const [rodadas, setRodadas] = useState(0);
  const fim = rodadas >= 20; // 20 x 15 s = 5 min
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
        ? "A página parou de se atualizar sozinha. Se algum item ainda estiver sem consulta, recarregue a página ou use \"Atualizar consultas\"."
        : "Consultando certidões e crédito do CNPJ automaticamente. A página se atualiza sozinha; costuma levar 1 a 2 minutos."}
    </p>
  );
}
