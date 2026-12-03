"use client";
import { useActionState } from "react";
import { cadastrarSocioDaReceita } from "@/app/actions/empresas";

export interface LinhaQSA { indice: number; nome: string; qualificacao?: string; cpfMascarado?: string; vinculado: boolean; pf: boolean }

/** Quadro societário da Receita: mostra quem já está vinculado e permite cadastrar quem falta só com o CPF. */
export function QuadroReceita({ empresaId, linhas }: { empresaId: string; linhas: LinhaQSA[] }) {
  if (!linhas.length) return null;
  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
      <p className="font-medium">Quadro societário na Receita</p>
      <ul className="space-y-2">{linhas.map((l) => <Linha key={l.indice} empresaId={empresaId} l={l} />)}</ul>
      <p className="text-xs text-slate-500">A Receita mostra só parte do CPF. Informe o CPF completo: o sistema confere com os dígitos da Receita antes de cadastrar.</p>
    </div>
  );
}

function Linha({ empresaId, l }: { empresaId: string; l: LinhaQSA }) {
  const [estado, acao, pendente] = useActionState(cadastrarSocioDaReceita.bind(null, empresaId, l.indice), null);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2">
      <span>{l.nome}{l.qualificacao ? ` · ${l.qualificacao}` : ""}{l.cpfMascarado ? ` · CPF ${l.cpfMascarado}` : ""}</span>
      {l.vinculado || estado?.ok ? (
        <span className="tag bg-teal-100 text-teal-800">Vinculado</span>
      ) : !l.pf ? (
        <span className="text-xs text-slate-500">Sócio pessoa jurídica</span>
      ) : (
        <form action={acao} className="flex items-center gap-2">
          <input name="cpf" placeholder="CPF completo" inputMode="numeric" className="input w-40 py-1" required />
          <button className="btn py-1" disabled={pendente}>{pendente ? "..." : "Cadastrar e vincular"}</button>
          {estado?.erro && <span className="text-xs text-red-600">{estado.erro}</span>}
        </form>
      )}
    </li>
  );
}
