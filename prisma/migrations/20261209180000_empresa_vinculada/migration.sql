-- Empresas vinculadas (aba Empresas) x CNPJs só consultados (aba Consultas)
ALTER TABLE "Empresa" ADD COLUMN "vinculada" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Empresa" ADD COLUMN "vinculadaEm" TIMESTAMP(3);
-- As empresas que já existem continuam na aba Empresas (nada some da lista); dá para desvincular uma a uma
UPDATE "Empresa" SET "vinculada" = true, "vinculadaEm" = "criadoEm";
