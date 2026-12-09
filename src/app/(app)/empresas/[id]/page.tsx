import { PaginaEmpresa } from "@/components/PaginaEmpresa";

// Certidões podem levar dezenas de segundos em cada órgão
export const maxDuration = 120;

// Aba Empresas: só vinculadas. CNPJ só consultado é levado para /consultas/[id].
export default async function Empresa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaginaEmpresa id={id} origem="empresas" />;
}
