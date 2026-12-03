"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cadastrarPorCPF } from "@/app/actions/socios";
import { TEXTO_CONSENTIMENTO } from "@/lib/lgpd";
import { Carregando } from "./Carregando";

/**
 * Cadastro de sócio só com o CPF: ao sair do campo (Tab, Enter ou clique fora) o sistema
 * busca os dados no bureau, cadastra, liga às empresas e consulta o nome limpo.
 */
export function NovoSocioCPF() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<React.ReactNode>(null);
  const [pedirNome, setPedirNome] = useState(false);
  const ultimo = useRef("");
  const cpfRef = useRef<HTMLInputElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const consRef = useRef<HTMLInputElement>(null);

  function enviar(forcar = false) {
    const cpf = (cpfRef.current?.value ?? "").replace(/\D/g, "");
    const nome = nomeRef.current?.value.trim() ?? "";
    if (pendente || cpf.length !== 11) return;
    if (!forcar && cpf === ultimo.current) return;
    if (pedirNome && !nome) return nomeRef.current?.focus();
    ultimo.current = cpf;
    setAviso(null);
    iniciar(async () => {
      const r = await cadastrarPorCPF(cpf, !!consRef.current?.checked, pedirNome ? nome : undefined);
      if ("id" in r && r.id) return router.push(`/socios/${r.id}`);
      if ("existente" in r && r.existente)
        return setAviso(<span>Já cadastrado: <Link href={`/socios/${r.existente.id}`} className="text-teal-800 underline">{r.existente.nome}</Link></span>);
      if ("pedirNome" in r && r.pedirNome) {
        setPedirNome(true);
        setAviso(<span className="text-amber-800">{r.aviso} Digite o nome completo e tecle Enter.</span>);
        setTimeout(() => nomeRef.current?.focus(), 0);
        return;
      }
      setAviso(<span className="text-red-600">{"erro" in r ? r.erro : "Não deu certo."}</span>);
      ultimo.current = "";
    });
  }

  return (
    <div className="space-y-4">
      <label className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        <input type="checkbox" ref={consRef} className="mt-1" />
        <span>
          <strong>Consentimento LGPD para consulta de crédito.</strong> {TEXTO_CONSENTIMENTO}
          <br />
          <span className="text-xs text-slate-500">Marque antes de digitar o CPF, e somente com o termo assinado pelo sócio arquivado. Sem ele, a consulta usa a base legal de proteção do crédito (LGPD, art. 7º, X).</span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="cpf">CPF *</label>
          <input
            id="cpf" ref={cpfRef} inputMode="numeric" autoFocus className="input" disabled={pendente}
            onBlur={() => enviar()}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enviar(true); } }}
            onChange={() => { if (pedirNome) setPedirNome(false); }}
          />
        </div>
        {pedirNome && (
          <div className="sm:col-span-2">
            <label className="label" htmlFor="nome">Nome completo *</label>
            <input
              id="nome" ref={nomeRef} className="input" disabled={pendente}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); enviar(true); } }}
            />
          </div>
        )}
      </div>
      <p className="text-sm">
        {pendente ? <Carregando texto="buscando dados do CPF, cadastrando e consultando o nome limpo" /> : aviso ?? <span className="text-slate-500">Digite o CPF e tecle Tab ou Enter. Nome, nascimento, mãe, endereço e contato vêm do bureau (Direct Data, R$ 0,16) e o nome limpo é consultado em seguida (R$ 4,36). O resto você completa na página do sócio.</span>}
      </p>
      {pedirNome && <button type="button" className="btn" disabled={pendente} onClick={() => enviar(true)}>Cadastrar sócio</button>}
    </div>
  );
}
