"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { tentarCertidoes } from "@/app/actions/empresas";

/**
 * Nova tentativa só das certidões escolhidas. Responde na hora: o quadro de cada uma fica "carregando"
 * e a tela se atualiza sozinha quando o órgão responde (o resultado também entra em Consultas e custos).
 */
export function TentarCertidoes({ empresaId, tipos, rotulo, ocupado, destaque = false }: {
  empresaId: string; tipos: string[]; rotulo: string; ocupado: boolean; destaque?: boolean;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const n = tipos.length;
  return (
    <div className="mt-2">
      <button
        type="button"
        className={destaque ? "btn" : "rounded border border-teal-700 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"}
        disabled={ocupado || pendente || n === 0}
        title={ocupado ? "Aguarde: tem consulta em andamento" : undefined}
        onClick={() =>
          iniciar(async () => {
            const msg = n > 1
              ? `Tentar emitir de novo ${n} certidões? Cada tentativa é cobrada pelo fornecedor (cerca de R$ 0,22 cada), mesmo se o órgão não emitir.`
              : "Tentar emitir de novo? A tentativa é cobrada pelo fornecedor (cerca de R$ 0,22), mesmo se o órgão não emitir.";
            if (!confirm(msg)) return;
            const r = await tentarCertidoes(empresaId, tipos);
            setAviso(r.iniciou ? null : r.aviso ?? null);
            router.refresh();
          })
        }
      >
        {pendente ? "Iniciando…" : rotulo}
      </button>
      {aviso && <p className="mt-1 text-xs text-amber-800">{aviso}</p>}
    </div>
  );
}
