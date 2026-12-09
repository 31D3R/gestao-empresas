import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sessaoAtual, EQUIPE } from "@/lib/auth";
import { relatorioEmpresaPDF } from "@/lib/relatorio-pdf";

export const dynamic = "force-dynamic";

// PDF com o que foi consultado e a saúde da empresa, montado na hora com os dados mais recentes.
// Equipe vê qualquer empresa; sócio só as empresas em que está vinculado.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sessaoAtual();
  if (!s) return new NextResponse("Não autorizado", { status: 401 });
  const { id } = await params;
  const permitido = EQUIPE.includes(s.perfil)
    || (s.perfil === "SOCIO" && !!s.socioId && !!(await db.empresaSocio.findFirst({ where: { empresaId: id, socioId: s.socioId }, select: { empresaId: true } })));
  if (!permitido) return new NextResponse("Não autorizado", { status: 403 });
  if (!(await db.empresa.findUnique({ where: { id }, select: { id: true } }))) return new NextResponse("Empresa não encontrada", { status: 404 });
  const { bytes, nome } = await relatorioEmpresaPDF(id, s.nome);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}
