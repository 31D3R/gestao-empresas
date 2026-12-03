"use client";
import { useState, useTransition } from "react";
import { consultarCredito } from "@/app/actions/socios";
import { Carregando } from "./Carregando";

export function BotaoCredito({ socioId, emAndamento = false }: { socioId: string; emAndamento?: boolean }) {
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        className="btn"
        disabled={pendente || emAndamento}
        onClick={() =>
          iniciar(async () => {
            if (!confirm("Esta consulta pode ser cobrada pelo provedor. Continuar?")) return;
            const r = await consultarCredito(socioId);
            setMsg(r.ok ?? r.erro ?? null);
          })
        }
      >
        Consultar nome limpo (CPF)
      </button>
      {pendente && <Carregando texto="consultando o bureau" />}
      {msg && !pendente && <span className="text-sm">{msg}</span>}
    </div>
  );
}
