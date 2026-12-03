import { NextResponse } from "next/server";
import { sessaoAtual, EQUIPE } from "@/lib/auth";
import { todosEmAndamento } from "@/lib/consultas/andamento";

export const dynamic = "force-dynamic";

// Itens esperando resposta em qualquer empresa. As listas de empresas e sócios perguntam a cada 3 s enquanto houver algum.
export async function GET() {
  const s = await sessaoAtual();
  if (!s || !EQUIPE.includes(s.perfil)) return new NextResponse("Não autorizado", { status: 401 });
  const itens = (await todosEmAndamento()).map((x) => `${x.empresaId}|${x.item}`);
  return NextResponse.json({ itens }, { headers: { "Cache-Control": "no-store" } });
}
