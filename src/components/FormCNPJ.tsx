"use client";
import { useActionState } from "react";
import { consultarCNPJ } from "@/app/actions/empresas";

/** `vincular`: na aba Empresas já cadastra na lista; na aba Consultas só consulta. */
export function FormCNPJ({ vincular }: { vincular: boolean }) {
  const [estado, acao, pendente] = useActionState(consultarCNPJ.bind(null, vincular), null);
  return (
    <form action={acao} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="flex-1">
        <label className="label">CNPJ</label>
        <input name="cnpj" required placeholder="00.000.000/0000-00" className="input" inputMode="numeric" />
      </div>
      <button className="btn" disabled={pendente}>{pendente ? "Consultando..." : vincular ? "Consultar e cadastrar" : "Consultar"}</button>
      {estado?.erro && <p className="text-sm text-red-600 sm:ml-2">{estado.erro}</p>}
    </form>
  );
}
