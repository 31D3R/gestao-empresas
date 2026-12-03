-- Itens de consulta esperando resposta (tela mostra "carregando"). Tabela nova, nada existente muda.
CREATE TABLE "ConsultaAndamento" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "iniciadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConsultaAndamento_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ConsultaAndamento_empresaId_item_key" ON "ConsultaAndamento"("empresaId", "item");
ALTER TABLE "ConsultaAndamento" ADD CONSTRAINT "ConsultaAndamento_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
