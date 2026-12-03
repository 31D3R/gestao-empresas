-- AlterEnum
ALTER TYPE "TipoConsulta" ADD VALUE 'CNPJ_CREDITO';

-- AlterTable
ALTER TABLE "Empresa" ADD COLUMN     "creditoAtualizadoEm" TIMESTAMP(3),
ADD COLUMN     "scoreCredito" INTEGER,
ADD COLUMN     "situacaoCredito" TEXT;

-- AlterTable
ALTER TABLE "Certidao" ADD COLUMN     "mensagem" TEXT,
ADD COLUMN     "provedor" TEXT;


-- Padroniza a situação cadastral (o painel de saúde compara com "ATIVA")
UPDATE "Empresa" SET "situacaoCadastral" = UPPER(TRIM("situacaoCadastral")) WHERE "situacaoCadastral" IS NOT NULL;
