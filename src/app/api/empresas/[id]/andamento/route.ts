import { NextResponse } from "next/server";
import { sessaoAtual, EQUIPE } from "@/lib/auth";
import { emAndamento } from "@/lib/consultas/andamento";

export const dynamic = "force-dynamic";

// Itens ainda esperando resposta. A tela pergunta a cada 3 s enquanto houver algum.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoAtual();
  if (!s || !EQUIPE.includes(s.perfil)) return new NextResponse("Não autorizado", { status: 401 });
  const { id } = await params;
  return NextResponse.json({ itens: await emAndamento(id) }, { headers: { "Cache-Control": "no-store" } });
}
