"use client";
import { useEffect, useRef, useState } from "react";

/** Link de download do relatório em PDF (montado na hora com os dados mais recentes). */
export function BaixarRelatorio({ empresaId, destaque = false }: { empresaId: string; destaque?: boolean }) {
  return (
    <a href={`/api/empresas/${empresaId}/relatorio`} className={destaque ? "btn inline-block" : "text-sm text-teal-800 underline"} download>
      Baixar relatório em PDF
    </a>
  );
}

/**
 * Aviso que aparece quando uma consulta disparada na tela termina: o relatório já sai com o resultado novo.
 * Só observa a tela; não dispara consulta nenhuma.
 */
export function RelatorioPronto({ empresaId, emAndamento }: { empresaId: string; emAndamento: boolean }) {
  const antes = useRef(emAndamento);
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    if (antes.current && !emAndamento) setPronto(true);
    if (emAndamento) setPronto(false);
    antes.current = emAndamento;
  }, [emAndamento]);
  if (!pronto) return null;
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 border-teal-300 bg-teal-50">
      <div>
        <p className="font-semibold text-teal-900">Consulta terminou. O relatório em PDF já está atualizado.</p>
        <p className="text-xs text-teal-900">Traz a saúde da empresa, a Receita, o crédito do CNPJ, as certidões (com o erro exato das que não saíram) e os sócios.</p>
      </div>
      <BaixarRelatorio empresaId={empresaId} destaque />
    </div>
  );
}
