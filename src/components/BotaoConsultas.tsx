"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { iniciarConsultas } from "@/app/actions/empresas";

/**
 * Começa as consultas e responde na hora. Cada item mostra "carregando" até o órgão responder,
 * e o resultado (ou o motivo da falha) aparece no próprio quadro do item.
 */
export function BotaoConsultas({ empresaId, provedores, emAndamento }: { empresaId: string; provedores: { credito: string | null; certidoes: string | null }; emAndamento: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [forcar, setForcar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const pagas = provedores.credito || provedores.certidoes;
  const ocupado = pendente || emAndamento;
  return (
    <div className="card space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Consultas automáticas</h2>
          <p className="text-xs text-slate-500">
            Receita (grátis) · Certidões e dívida ativa da União: {provedores.certidoes ?? "não ligada"} · Crédito do CNPJ: {provedores.credito ?? "não ligada"} · CPF dos sócios: na página de cada sócio
          </p>
          <p className="text-xs text-slate-500">Atualiza só quando você clicar. Não há monitoramento automático.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {pagas && (
            <label className="flex items-center gap-1 text-xs text-slate-600">
              <input type="checkbox" checked={forcar} onChange={(e) => setForcar(e.target.checked)} /> consultar de novo mesmo se recente
            </label>
          )}
          <button
            className="btn"
            disabled={ocupado}
            title={emAndamento ? "Aguarde: os itens com \"carregando\" ainda estão sendo consultados" : undefined}
            onClick={() =>
              iniciar(async () => {
                if (forcar && !confirm("Todas as consultas serão feitas de novo e cobradas pelo fornecedor. Continuar?")) return;
                const r = await iniciarConsultas(empresaId, forcar);
                setAviso(r.iniciou ? null : "Já tem uma consulta em andamento para esta empresa.");
                router.refresh();
              })
            }
          >
            Atualizar consultas
          </button>
        </div>
      </div>
      {aviso && <p className="text-xs text-amber-800">{aviso}</p>}
    </div>
  );
}
