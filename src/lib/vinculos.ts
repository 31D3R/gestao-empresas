import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};

/** Liga (ou atualiza) sócio e empresa. Usado tanto na página da empresa quanto na do sócio. */
export async function salvarVinculo(empresaId: string, socioId: string, form: FormData) {
  if (!empresaId || !socioId) return;
  const p = txt(form, "participacao");
  const n = p ? Number(p.replace("%", "").replace(",", ".")) : null;
  const dados = { qualificacao: txt(form, "qualificacao"), participacao: n != null && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null };
  await db.empresaSocio.upsert({
    where: { empresaId_socioId: { empresaId, socioId } },
    update: dados,
    create: { empresaId, socioId, ...dados },
  });
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath(`/consultas/${empresaId}`);
  revalidatePath(`/socios/${socioId}`);
}

export async function removerVinculo(empresaId: string, socioId: string) {
  await db.empresaSocio.deleteMany({ where: { empresaId, socioId } });
  revalidatePath(`/empresas/${empresaId}`);
  revalidatePath(`/consultas/${empresaId}`);
  revalidatePath(`/socios/${socioId}`);
}
