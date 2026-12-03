/**
 * Entrada do programa na Cloudflare: o site montado pelo adaptador OpenNext, mais o que na Vercel vem da plataforma.
 *
 * - Cache: o `s-maxage` do site não põe nada no cache da Cloudflare. Quem põe é a entrada `ArquivosAbertos`, a única com
 *   `cache` ligado no `wrangler.jsonc`, e ela só recebe os arquivos abertos das emendas. O cache não separa visitantes (o
 *   cookie não entra na chave), e por isso página com login não pode passar por ali.
 * - Horários: os do `vercel.json`. O evento vira a mesma chamada que a Vercel faz, por dentro, sem sair para a internet.
 *   Eles só disparam se estiverem em `triggers.crons`.
 * - Endereço de teste (`*.workers.dev`): nenhuma página vai para o Google.
 */
import { WorkerEntrypoint } from "cloudflare:workers";
import vercel from "../vercel.json" with { type: "json" };
import site from "../.open-next/worker.js";
export * from "../.open-next/worker.js";

const ARQUIVO_ABERTO = /^\/emendas\/dados\/[^/]+$/;
/** Vale só para a Cloudflare e manda sobre o `Cache-Control`. Sem ele, ela guardaria até resposta sem validade escrita. */
const DA_BORDA = "Cloudflare-CDN-Cache-Control";

/** Quanto a borda guarda a resposta: o `s-maxage` do site, se ele disse um; o resto, nada. */
function validadeNaBorda(resposta) {
  const cache = resposta.headers.get("cache-control") ?? "";
  const segundos = (nome) => new RegExp(`\\b${nome}=(\\d+)`).exec(cache)?.[1];
  const validade = segundos("s-maxage");
  if (resposta.status !== 200 || !validade || /private|no-store|no-cache/.test(cache) || resposta.headers.has("set-cookie")) return "no-store";
  // Depois da validade, a cópia antiga serve enquanto a nova é feita. Sem `stale-if-error`, serviria sem prazo se o site caísse.
  const depois = segundos("stale-while-revalidate") ?? 0;
  return `public, max-age=${validade}, stale-while-revalidate=${depois}, stale-if-error=${depois}`;
}

export class ArquivosAbertos extends WorkerEntrypoint {
  async fetch(pedido) {
    const resposta = await site.fetch(pedido, this.env, this.ctx);
    const saida = new Response(resposta.body, resposta);
    saida.headers.set(DA_BORDA, validadeNaBorda(resposta));
    return saida;
  }
}

function semIdentidade(pedido) {
  const headers = new Headers(pedido.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  return new Request(pedido, { headers });
}

const entrada = {
  async fetch(pedido, env, ctx) {
    const { pathname, hostname } = new URL(pedido.url);
    const aberto = (pedido.method === "GET" || pedido.method === "HEAD") && ARQUIVO_ABERTO.test(pathname);
    const deTeste = hostname.endsWith(".workers.dev");
    const resposta = aberto ? await ctx.exports.ArquivosAbertos.fetch(semIdentidade(pedido)) : await site.fetch(pedido, env, ctx);
    if (!aberto && !deTeste) return resposta;
    const saida = new Response(resposta.body, resposta);
    saida.headers.delete(DA_BORDA);
    // Aqui, e não na resposta que vai ao cache: a cópia guardada serve também ao domínio.
    if (deTeste) saida.headers.set("X-Robots-Tag", "noindex, nofollow");
    return saida;
  },

  async scheduled(evento, env, ctx) {
    const rota = vercel.crons.find((c) => c.schedule === evento.cron)?.path;
    if (!rota) throw new Error(`agendador: nenhum endereço para o horário "${evento.cron}"`);
    const pedido = new Request(`https://ponteprojetos.com.br${rota}`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
    const resposta = await site.fetch(pedido, env, ctx);
    await resposta.text(); // a rota só termina o trabalho quando o corpo é lido
    console.log("AGENDADOR " + JSON.stringify({ horario: evento.cron, rota, codigo: resposta.status }));
    if (!resposta.ok) throw new Error(`agendador: ${rota} respondeu ${resposta.status}`); // aparece como falha no painel da Cloudflare
  },
};
export default entrada;
