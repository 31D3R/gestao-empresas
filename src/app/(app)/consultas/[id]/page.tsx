import { PaginaEmpresa } from "@/components/PaginaEmpresa";

// Certidões podem levar dezenas de segundos em cada órgão
export const maxDuration = 120;

// Resultado completo de um CNPJ consultado, dentro da aba Consultas e custos (vinculado ou não).
export default async function ConsultaEmpresa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaginaEmpresa id={id} origem="consultas" />;
}
