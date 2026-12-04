/**
 * A Meta não oferece API para criar conta de Instagram (só para conectar conta
 * Profissional já existente). Para empresa sem Instagram, montamos os dados
 * prontos para a equipe criar a conta no celular e depois clicar em Conectar.
 */
interface EmpresaBase {
  razaoSocial: string;
  nomeFantasia: string | null;
  municipio: string | null;
  uf: string | null;
  telefone: string | null;
  email: string | null;
  siteUrl: string | null;
  cnaePrincipal: string | null;
}

const PALAVRAS_SOCIETARIAS = /\b(ltda|me|epp|eireli|s\/?a|sa|ss|limitada|unipessoal|comercio|comércio|servicos|serviços|e|de|da|do|das|dos)\b/gi;

function limpar(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Sugestões de @ (até 30 caracteres, só letras, números, ponto e _). */
export function sugerirUsuarios(e: EmpresaBase): string[] {
  const nome = limpar(e.nomeFantasia || e.razaoSocial).replace(PALAVRAS_SOCIETARIAS, " ").replace(/[^a-z0-9 ]/g, " ").trim();
  const partes = nome.split(/\s+/).filter(Boolean);
  if (!partes.length) return [];
  const junto = partes.join("");
  const cidade = e.municipio ? limpar(e.municipio).replace(/[^a-z0-9]/g, "") : "";
  const dominio = e.siteUrl ? limpar(e.siteUrl).replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[./]/)[0].replace(/[^a-z0-9]/g, "") : "";
  const lista = [dominio, junto, partes.join("."), partes.join("_"), cidade && `${junto}.${cidade}`, `${junto}.oficial`];
  return [...new Set(lista.filter(Boolean).map((u) => u.slice(0, 30)))].slice(0, 5);
}

/** Bio com até 150 caracteres, sem clichês. */
export function sugerirBio(e: EmpresaBase): string {
  const cnae = e.cnaePrincipal?.replace(/^[\d.\-/ ]+/, "").trim();
  const atividade = cnae && !/n[ãa]o especificad|outr[oa]s/i.test(cnae) && cnae.length <= 60 ? cnae : null;
  const linhas = [
    atividade ? atividade.charAt(0).toUpperCase() + atividade.slice(1).toLowerCase() : null,
    e.municipio ? `${e.municipio}${e.uf ? `/${e.uf}` : ""}` : null,
    e.telefone ? `WhatsApp ${e.telefone}` : null,
  ].filter(Boolean) as string[];
  let bio = "";
  for (const l of linhas) if ((bio + (bio ? "\n" : "") + l).length <= 150) bio += (bio ? "\n" : "") + l;
  return bio;
}

/** Nome fantasia, ou razão social sem LTDA/ME/EPP e com iniciais maiúsculas. */
function nomeExibicao(e: EmpresaBase) {
  if (e.nomeFantasia) return e.nomeFantasia;
  return e.razaoSocial
    .replace(/\s+(ltda|me|epp|eireli|s\/?a|unipessoal)\.?$/gi, "")
    .replace(/\s+(ltda|me|epp|eireli|s\/?a|unipessoal)\.?$/gi, "")
    .toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase())
    .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, (m) => m.toLowerCase());
}

export function dadosNovoInstagram(e: EmpresaBase) {
  return {
    nome: nomeExibicao(e).slice(0, 30),
    usuarios: sugerirUsuarios(e),
    bio: sugerirBio(e),
    link: e.siteUrl,
    email: e.email,
    telefone: e.telefone,
  };
}
