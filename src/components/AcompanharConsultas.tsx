"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Enquanto houver item "carregando", pergunta ao servidor a cada 3 s.
 * Quando algum item termina, recarrega os dados da página (sem recarregar a página inteira).
 */
export function AcompanharConsultas({ empresaId, itens }: { empresaId: string; itens: string[] }) {
  const router = useRouter();
  const atual = useRef(itens.slice().sort().join(","));
  atual.current = itens.slice().sort().join(",");
  const ativo = itens.length > 0;
  useEffect(() => {
    if (!ativo) return;
    let parar = false;
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/empresas/${empresaId}/andamento`, { cache: "no-store" });
        if (!r.ok || parar) return;
        const { itens: agora } = (await r.json()) as { itens: string[] };
        if (agora.slice().sort().join(",") !== atual.current) router.refresh();
      } catch {
        /* rede instável: tenta de novo no próximo ciclo */
      }
    }, 3000);
    return () => {
      parar = true;
      clearInterval(t);
    };
  }, [ativo, empresaId, router]);
  return null;
}
