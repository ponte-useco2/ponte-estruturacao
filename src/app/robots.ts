import type { MetadataRoute } from "next";

/**
 * robots.txt (12/11/2026). Antes dava 404.
 *
 * As áreas com login, as salas de cliente, a API e o protótipo da plataforma
 * ficam fora da indexação. Isso NÃO é controle de acesso: quem protege essas
 * rotas é o login e a senha da sala. O robots só evita que o buscador gaste
 * tempo nelas ou guarde a tela de entrada como resultado.
 *
 * Portal das emendas federais na PB (17/11/2026): `/emendas` é público e
 * indexável (entra pelo `allow: "/"`). Ficam fora só a troca de preferência de
 * acessibilidade (redireciona) e o arquivo do recorte filtrado, que tem um
 * endereço por combinação de filtro e faria o buscador baixar a base sem fim;
 * os arquivos completos (`/emendas/dados/linhas.csv` e os outros) ficam.
 *
 * Variantes com consulta (24/11/2026), depois da sobrecarga de 20–21/11: filtro, ordem, página e período vão no
 * endereço, e cada combinação é uma página nova que vai ao banco. Ficam fora as variantes com `?` das listas (a página
 * sem consulta continua aberta), a busca e o formulário de abrir emenda por código. A ficha da emenda com a volta (`?de=`)
 * continua aberta: o dado dela é o mesmo da ficha sem consulta, guardado em cache, e ela declara o canônico.
 * `*` no meio da regra é entendido pelo Google e pelo Bing.
 */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ponteprojetos.com.br";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/mapa",
        "/sala",
        "/oportunidades",
        "/carteira",
        "/plataforma/app",
        "/auth",
        "/api",
        "/emendas/preferencias",
        "/emendas/dados/recorte",
        "/emendas?",
        "/emendas/registros?",
        "/emendas/municipios?",
        "/emendas/municipios/*?",
        "/emendas/parlamentares?",
        "/emendas/parlamentares/*?",
        "/emendas/lista",
        "/emendas/buscar",
        "/emendas/emenda?",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
