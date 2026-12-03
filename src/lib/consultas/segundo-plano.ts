import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { atualizarTudo, prepararConsultas, precisaAtualizar } from "./servico";

/**
 * Roda as consultas depois de responder ao navegador; a tela acompanha pelo "carregando" de cada item.
 * Fica fora do arquivo de server actions de propósito: nada aqui pode ser chamado direto pelo navegador.
 */
export function rodarEmSegundoPlano(empresaId: string, usuarioId: string | null, forcar: boolean) {
  after(async () => {
    try {
      await atualizarTudo(empresaId, usuarioId, forcar);
    } catch (e) {
      console.error("consultas em segundo plano:", (e as Error).message);
    }
    revalidatePath(`/empresas/${empresaId}`);
    revalidatePath("/");
  });
}

/** Página da empresa: ao abrir, consulta sozinho o que estiver faltando ou vencido. */
export async function autoAtualizar(empresaId: string, usuarioId: string) {
  if (!(await precisaAtualizar(empresaId))) return;
  if (await prepararConsultas(empresaId)) rodarEmSegundoPlano(empresaId, usuarioId, false);
}
