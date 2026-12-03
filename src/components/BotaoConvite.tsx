"use client";
import { useState, useTransition } from "react";
import { gerarConvite } from "@/app/actions/socios";

/** Gera o link para o sócio autorizar a consulta pelo celular e facilita o envio por WhatsApp. */
export function BotaoConvite({ socioId, telefone, nome }: { socioId: string; telefone?: string | null; nome: string }) {
  const [pendente, iniciar] = useTransition();
  const [url, setUrl] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const fone = (telefone ?? "").replace(/\D/g, "");
  const texto = (u: string) => `Olá, ${nome.split(" ")[0]}! Para acompanharmos a saúde de crédito da empresa, preciso da sua autorização para consultar seu CPF. É só abrir o link e confirmar (vale 7 dias): ${u}`;
  return (
    <div className="space-y-2">
      <button type="button" className="btn-sec" disabled={pendente} onClick={() => iniciar(async () => { setUrl((await gerarConvite(socioId)).url); setCopiado(false); })}>
        {pendente ? "Gerando..." : url ? "Gerar outro link" : "Pedir autorização por link"}
      </button>
      {url && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2 text-xs">
          <p className="break-all">{url}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="text-teal-800 underline" onClick={() => { navigator.clipboard.writeText(texto(url)); setCopiado(true); }}>{copiado ? "Mensagem copiada" : "Copiar mensagem"}</button>
            {fone && <a className="text-teal-800 underline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${fone.length <= 11 ? `55${fone}` : fone}?text=${encodeURIComponent(texto(url))}`}>Enviar pelo WhatsApp</a>}
          </div>
          <p className="text-slate-500">Vale 7 dias e só pode ser usado uma vez. Gerar outro cancela este.</p>
        </div>
      )}
    </div>
  );
}
