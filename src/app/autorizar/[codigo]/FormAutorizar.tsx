"use client";
import { useActionState } from "react";
import { aceitarConvite } from "@/app/actions/socios";

export function FormAutorizar({ codigo }: { codigo: string }) {
  const [estado, acao, pendente] = useActionState(aceitarConvite.bind(null, codigo), null);
  return (
    <form action={acao} className="space-y-3">
      <label className="flex gap-3">
        <input type="checkbox" name="aceito" className="mt-1" required />
        <span>Li e autorizo a consulta do meu CPF nos termos acima.</span>
      </label>
      <button className="btn w-full" disabled={pendente}>{pendente ? "Registrando..." : "Autorizar"}</button>
      {estado?.erro && <p className="text-red-600">{estado.erro}</p>}
    </form>
  );
}
