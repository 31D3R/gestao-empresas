-- AlterTable
ALTER TABLE "Socio" ADD COLUMN     "consentimentoAgente" TEXT,
ADD COLUMN     "consentimentoIp" TEXT,
ADD COLUMN     "consentimentoOrigem" TEXT,
ADD COLUMN     "conviteExpira" TIMESTAMP(3),
ADD COLUMN     "conviteHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Socio_conviteHash_key" ON "Socio"("conviteHash");

