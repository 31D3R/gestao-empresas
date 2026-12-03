-- PDF de certidão enviado pela equipe (tabela nova, nada é alterado nas existentes)
CREATE TABLE "ArquivoCertidao" (
    "id" TEXT NOT NULL,
    "certidaoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "conteudo" BYTEA NOT NULL,
    "enviadoPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ArquivoCertidao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ArquivoCertidao_certidaoId_key" ON "ArquivoCertidao"("certidaoId");
ALTER TABLE "ArquivoCertidao" ADD CONSTRAINT "ArquivoCertidao_certidaoId_fkey" FOREIGN KEY ("certidaoId") REFERENCES "Certidao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
