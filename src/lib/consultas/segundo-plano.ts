import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { atualizarTudo } from "./servico";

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
