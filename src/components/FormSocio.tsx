"use client";
import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { previaCPF, salvarSocio } from "@/app/actions/socios";
import { Carregando } from "./Carregando";
import { TEXTO_CONSENTIMENTO } from "@/lib/lgpd";
import { Campo } from "./Campo";

type S = Record<string, string | number | boolean | null>;
const v = (s: S | undefined, k: string) => (s?.[k] as string | number | null) ?? null;

export function FormSocio({ socio }: { socio?: S }) {
  const [estado, acao, pendente] = useActionState(salvarSocio.bind(null, socio ? String(socio.id) : null), null);
  const formRef = useRef<HTMLFormElement>(null);
  const ultimoCPF = useRef("");
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<React.ReactNode>(null);

  // Novo sócio: ao sair do CPF (Tab, Enter ou clique fora), confere, puxa o nome do quadro da Receita
  // e, achando, já cadastra e consulta o nome limpo.
  async function aoSairDoCPF(valor: string) {
    const cpf = valor.replace(/\D/g, "");
    if (socio || cpf.length !== 11 || cpf === ultimoCPF.current || pendente) return;
    ultimoCPF.current = cpf;
    setBuscando(true);
    setAviso(null);
    try {
      const r = await previaCPF(cpf);
      const form = formRef.current;
      if (!form) return;
      const campoNome = form.elements.namedItem("nome") as HTMLInputElement;
      if ("erro" in r && r.erro) return setAviso(<span className="text-red-600">{r.erro}</span>);
      if ("existente" in r && r.existente)
        return setAviso(<span>Já cadastrado: <Link href={`/socios/${r.existente.id}`} className="text-teal-800 underline">{r.existente.nome}</Link></span>);
      const achados = "achados" in r ? r.achados ?? [] : [];
      if ("nome" in r && r.nome) {
        campoNome.value = r.nome;
        setAviso(<span className="text-teal-800">Sócio de {achados.map((a) => a.razaoSocial).join(", ")}. Cadastrando e consultando o nome limpo...</span>);
        form.requestSubmit();
        return;
      }
      if (achados.length) setAviso(<span className="text-amber-800">Os dígitos batem com mais de um nome no quadro da Receita. Digite o nome completo e clique em Cadastrar sócio.</span>);
      else setAviso(<span className="text-amber-800">CPF não está no quadro de sócios de nenhuma empresa cadastrada. Digite o nome e clique em Cadastrar sócio: a consulta do nome limpo roda junto.</span>);
      if (!campoNome.value) campoNome.focus();
    } finally {
      setBuscando(false);
    }
  }

  return (
    <form ref={formRef} action={acao} className="space-y-6">
      {!socio && <input type="hidden" name="consultarAoCadastrar" value="on" />}
      <section className="grid gap-3 sm:grid-cols-3">
        <Campo nome="nome" rotulo="Nome completo *" valor={v(socio, "nome")} required className="sm:col-span-2" />
        <div>
          <Campo
            nome="cpf" rotulo="CPF *" valor={v(socio, "cpf")} required disabled={!!socio} inputMode="numeric" autoFocus={!socio}
            onBlur={(e) => aoSairDoCPF(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !socio) { e.preventDefault(); aoSairDoCPF(e.currentTarget.value); }
            }}
          />
          {(buscando || aviso) && <p className="mt-1 text-xs">{buscando ? <Carregando texto="procurando o CPF" /> : aviso}</p>}
        </div>
        <Campo nome="rg" rotulo="RG" valor={v(socio, "rg")} />
        <Campo nome="dataNascimento" rotulo="Nascimento" valor={v(socio, "dataNascimento")} tipo="date" />
        <div>
          <label className="label">Estado civil</label>
          <select name="estadoCivil" defaultValue={String(v(socio, "estadoCivil") ?? "")} className="input">
            <option value="">—</option>
            <option>Solteiro(a)</option><option>Casado(a)</option><option>União estável</option>
            <option>Divorciado(a)</option><option>Viúvo(a)</option>
          </select>
        </div>
        <Campo nome="profissao" rotulo="Profissão" valor={v(socio, "profissao")} />
        <Campo nome="nomeMae" rotulo="Nome da mãe" valor={v(socio, "nomeMae")} className="sm:col-span-2" />
        <Campo nome="email" rotulo="E-mail" valor={v(socio, "email")} tipo="email" />
        <Campo nome="telefone" rotulo="Telefone / WhatsApp" valor={v(socio, "telefone")} />
        <Campo nome="rendaMensal" rotulo="Renda mensal (R$)" valor={v(socio, "rendaMensal")} />
      </section>
      <section className="grid gap-3 sm:grid-cols-6">
        <Campo nome="cep" rotulo="CEP" valor={v(socio, "cep")} />
        <Campo nome="logradouro" rotulo="Endereço" valor={v(socio, "logradouro")} className="sm:col-span-3" />
        <Campo nome="numero" rotulo="Número" valor={v(socio, "numero")} />
        <Campo nome="complemento" rotulo="Compl." valor={v(socio, "complemento")} />
        <Campo nome="bairro" rotulo="Bairro" valor={v(socio, "bairro")} className="sm:col-span-2" />
        <Campo nome="municipio" rotulo="Cidade" valor={v(socio, "municipio")} className="sm:col-span-3" />
        <Campo nome="uf" rotulo="UF" valor={v(socio, "uf")} maxLength={2} />
      </section>
      <div>
        <label className="label">Observações</label>
        <textarea name="observacoes" defaultValue={String(v(socio, "observacoes") ?? "")} className="input" rows={2} />
      </div>
      <label className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        <input type="checkbox" name="consentimento" defaultChecked={!!socio?.consentimentoConsulta} className="mt-1" />
        <span>
          <strong>Consentimento LGPD para consulta de crédito.</strong> {TEXTO_CONSENTIMENTO}
          <br />
          <span className="text-xs text-slate-500">Marque somente com o termo assinado pelo sócio arquivado.</span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pendente}>{socio ? "Salvar" : "Cadastrar sócio"}</button>
        {pendente && !socio && <Carregando texto="cadastrando e consultando o nome limpo" />}
        {estado?.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
        {estado?.ok && <span className="text-sm text-teal-700">{estado.ok}</span>}
      </div>
    </form>
  );
}
