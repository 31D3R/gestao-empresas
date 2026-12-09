-- Dívida ativa da União (lista de devedores da PGFN, via Infosimples)
ALTER TYPE "TipoConsulta" ADD VALUE 'DIVIDA_ATIVA_UNIAO';
ALTER TABLE "Empresa" ADD COLUMN "dividaAtivaTotal" DECIMAL(14,2);
ALTER TABLE "Empresa" ADD COLUMN "dividaAtivaEm" TIMESTAMP(3);
