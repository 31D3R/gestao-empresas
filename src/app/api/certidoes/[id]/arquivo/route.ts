import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessaoAtual, EQUIPE } from "@/lib/auth";

const TIPOS_OK = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

// PDF ou print da certidão enviado pela equipe. Só a equipe logada abre.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoAtual();
  if (!s || !EQUIPE.includes(s.perfil)) return new NextResponse("Não autorizado", { status: 401 });
  const { id } = await params;
  const a = await db.arquivoCertidao.findUnique({ where: { certidaoId: id } });
  if (!a) return new NextResponse("Arquivo não encontrado", { status: 404 });
  return new NextResponse(Buffer.from(a.conteudo), {
    headers: {
      "Content-Type": TIPOS_OK.has(a.tipoMime) ? a.tipoMime : "application/octet-stream",
      "Content-Disposition": `inline; filename="${a.nome.replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
