"use client";
import { useState, useTransition } from "react";
import { atualizarConsultas } from "@/app/actions/empresas";
import type { Passo } from "@/lib/consultas/servico";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function BotaoConsultas({ empresaId, provedores }: { empresaId: string; provedores: { credito: string | null; certidoes: string | null } }) {
  const [pendente, iniciar] = useTransition();
  const [forcar, setForcar] = useState(false);
  const [passos, setPassos] = useState<Passo[] | null>(null);
  const pagas = provedores.credito || provedores.certidoes;
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Consultas automáticas</h2>
          <p className="text-xs text-slate-500">
            Receita (grátis) · Certidões: {provedores.certidoes ?? "não ligada"} · Crédito CNPJ e CPF dos sócios: {provedores.credito ?? "não ligada"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {pagas && (
            <label className="flex items-center gap-1 text-xs text-slate-600">
              <input type="checkbox" checked={forcar} onChange={(e) => setForcar(e.target.checked)} /> consultar de novo mesmo se recente
            </label>
          )}
          <button
            className="btn"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                if (pagas && !confirm(forcar ? "Todas as consultas serão feitas de novo e cobradas pelo fornecedor. Continuar?" : "Consultas vencidas ou faltando serão cobradas pelo fornecedor. Continuar?")) return;
                setPassos(null);
                const r = await atualizarConsultas(empresaId, forcar);
                setPassos(r.passos);
              })
            }
          >
            {pendente ? "Consultando (pode levar 1 minuto)..." : "Atualizar consultas"}
          </button>
        </div>
      </div>
      {passos && (
        <ul className="space-y-1 text-sm">
          {passos.map((p, i) => (
            <li key={i} className={`flex justify-between gap-3 rounded px-3 py-1.5 ${p.ok ? "bg-slate-50" : "bg-amber-50"}`}>
              <span><strong className="font-medium">{p.item}:</strong> {p.msg}</span>
              {p.custo > 0 && <span className="whitespace-nowrap text-slate-500">{brl(p.custo)}</span>}
            </li>
          ))}
          <li className="text-right text-xs text-slate-500">Total desta atualização: {brl(passos.reduce((s, p) => s + p.custo, 0))}</li>
        </ul>
      )}
    </div>
  );
}
