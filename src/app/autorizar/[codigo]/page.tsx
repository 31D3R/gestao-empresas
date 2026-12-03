import { db } from "@/lib/db";
import { hashCodigo } from "@/lib/convite";
import { TEXTO_CONSENTIMENTO } from "@/lib/lgpd";
import { FormAutorizar } from "./FormAutorizar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Autorização de consulta", robots: { index: false, follow: false } };

/** Página pública, aberta pelo sócio no celular. Mostra só o primeiro nome e o CPF mascarado. */
export default async function Autorizar({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const s = await db.socio.findUnique({ where: { conviteHash: hashCodigo(codigo) }, select: { nome: true, cpf: true, conviteExpira: true } });
  const valido = !!s?.conviteExpira && s.conviteExpira > new Date();
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <h1 className="text-xl font-semibold">Autorização de consulta de crédito</h1>
      {!valido || !s ? (
        <p className="card text-sm">Este link é inválido, já foi usado ou venceu. Peça um novo link à equipe.</p>
      ) : (
        <div className="card space-y-4 text-sm">
          <p>Olá, <strong>{s.nome.split(" ")[0]}</strong>. CPF ***.{s.cpf.slice(3, 6)}.{s.cpf.slice(6, 9)}-**</p>
          <p className="rounded-lg bg-slate-50 p-3 leading-relaxed">{TEXTO_CONSENTIMENTO}</p>
          <p className="text-xs text-slate-500">
            A consulta mostra negativações, protestos e score. O resultado fica visível só para a equipe interna e é usado para acompanhar a saúde
            financeira da empresa. Você pode pedir o cancelamento desta autorização a qualquer momento à equipe.
          </p>
          <FormAutorizar codigo={codigo} />
        </div>
      )}
    </main>
  );
}
