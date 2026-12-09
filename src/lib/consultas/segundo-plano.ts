import { after } from "next/server";
import { revalidatePath } from "next/cache";
import type { TipoCertidao } from "@prisma/client";
import { atualizarTudo, tentarCertidoesDeNovo } from "./servico";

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
    revalidatePath(`/consultas/${empresaId}`);
    revalidatePath("/consultas");
    revalidatePath("/");
  });
}

/** Nova tentativa só das certidões escolhidas, em segundo plano (mesmo acompanhamento por "carregando"). */
export function tentarCertidoesEmSegundoPlano(empresaId: string, usuarioId: string | null, tipos: TipoCertidao[]) {
  after(async () => {
    try {
      await tentarCertidoesDeNovo(empresaId, usuarioId, tipos);
    } catch (e) {
      console.error("certidões em segundo plano:", (e as Error).message);
    }
    revalidatePath(`/empresas/${empresaId}`);
    revalidatePath(`/consultas/${empresaId}`);
    revalidatePath("/consultas");
    revalidatePath("/");
  });
}
