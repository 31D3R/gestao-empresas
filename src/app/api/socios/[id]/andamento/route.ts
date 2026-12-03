import { NextResponse } from "next/server";
import { sessaoAtual, EQUIPE } from "@/lib/auth";
import { cpfEmAndamento } from "@/lib/consultas/andamento";

export const dynamic = "force-dynamic";

// CPF do sócio esperando resposta do bureau. A página do sócio pergunta a cada 3 s enquanto estiver.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoAtual();
  if (!s || !EQUIPE.includes(s.perfil)) return new NextResponse("Não autorizado", { status: 401 });
  const { id } = await params;
  return NextResponse.json({ itens: await cpfEmAndamento(id) }, { headers: { "Cache-Control": "no-store" } });
}
