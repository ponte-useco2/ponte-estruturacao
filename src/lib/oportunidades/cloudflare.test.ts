/**
 * O site na Cloudflare (03/12/2026): a entrada do programa (`cloudflare/worker.mjs`), a configuração (`wrangler.jsonc`) e os
 * cabeçalhos de `public/_headers`. A entrada roda de verdade, com o site montado trocado por uma imitação.
 *
 * O que não pode acontecer: página com login no cache da borda, que não separa visitantes; os horários da Vercel e da
 * Cloudflare rodando em dobro; o endereço de teste no Google; um cabeçalho de segurança mudar só num dos dois lugares.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import nextConfig from "../../../next.config.ts";
import vercel from "../../../vercel.json" with { type: "json" };
import { carregarComTrocas } from "./carregar-com-trocas.ts";

const web = new URL("../../../", import.meta.url);
const ler = (arquivo: string) => fs.readFileSync(new URL(arquivo, web), "utf-8");

// ================================================================ a entrada

type Entrada = { fetch(pedido: Request): Promise<Response> };
type Programa = {
  default: {
    fetch(pedido: Request, env: unknown, ctx: unknown): Promise<Response>;
    scheduled(evento: { cron: string }, env: unknown, ctx: unknown): Promise<void>;
  };
  ArquivosAbertos: new (ctx: unknown, env: unknown) => Entrada;
};
const palco = globalThis as unknown as { site: (pedido: Request) => Response };
const programa = await carregarComTrocas<Programa>(new URL("cloudflare/worker.mjs", web), {
  "cloudflare:workers": "export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }",
  "../.open-next/worker.js": "export default { fetch: async (pedido) => globalThis.site(pedido) };",
});
const NO_AR = "https://ponteprojetos.com.br";
const DE_TESTE = "https://ponte-site.exemplo.workers.dev";
const CACHE_DO_SITE = "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400";
const NA_BORDA = "public, max-age=21600, stale-while-revalidate=86400, stale-if-error=86400";

/**
 * Faz o pedido à entrada principal e conta o que cada parte recebeu e devolveu. `borda` imita o cache da Cloudflare, cuja
 * chave é o caminho com a consulta, sem o nome do site.
 */
async function pedir(endereco: string, resposta: () => Response, opcoes?: RequestInit, borda = new Map<string, Response>()) {
  const r = { noSite: [] as Request[], naGuardada: [] as Request[], daGuardada: null as Response | null };
  palco.site = (pedido) => {
    r.noSite.push(pedido);
    return resposta();
  };
  const env = { CRON_SECRET: "segredo" };
  const ctx: { exports: { ArquivosAbertos: Entrada } } = {
    exports: {
      ArquivosAbertos: {
        async fetch(pedido) {
          r.naGuardada.push(pedido);
          const { pathname, search } = new URL(pedido.url);
          r.daGuardada = borda.get(pathname + search) ?? (await new programa.ArquivosAbertos(ctx, env).fetch(pedido));
          if (r.daGuardada.headers.get("cloudflare-cdn-cache-control") !== "no-store") borda.set(pathname + search, r.daGuardada);
          return r.daGuardada.clone();
        },
      },
    },
  };
  return { ...r, aoVisitante: await programa.default.fetch(new Request(endereco, opcoes), env, ctx), daGuardada: r.daGuardada as Response | null };
}
const comCache = (extra: Record<string, string> = {}) => () => new Response("a;b", { headers: { "cache-control": CACHE_DO_SITE, ...extra } });

test("o arquivo aberto vai ao cache da borda por 6 horas, e o visitante recebe o cabeçalho do site", async () => {
  const r = await pedir(`${NO_AR}/emendas/dados/linhas-2025.csv`, comCache());
  assert.equal(r.daGuardada?.headers.get("cloudflare-cdn-cache-control"), NA_BORDA);
  assert.equal(r.aoVisitante.headers.get("cache-control"), CACHE_DO_SITE);
  assert.equal(r.aoVisitante.headers.get("cloudflare-cdn-cache-control"), null);
  assert.equal(await r.aoVisitante.text(), "a;b");
});

test("nada mais entra no cache: sem validade, erro, privado, sem s-maxage ou com cookie", async () => {
  const respostas: [string, () => Response][] = [
    ["200 sem Cache-Control", () => new Response("x")],
    ["503 com no-store", () => new Response("x", { status: 503, headers: { "cache-control": "no-store" } })],
    ["404 com s-maxage", () => new Response("x", { status: 404, headers: { "cache-control": CACHE_DO_SITE } })],
    ["200 privado", () => new Response("x", { headers: { "cache-control": "private, s-maxage=21600" } })],
    ["200 só com max-age", () => new Response("x", { headers: { "cache-control": "public, max-age=60" } })],
    ["200 com cookie", comCache({ "set-cookie": "a=1" })],
  ];
  for (const [nome, resposta] of respostas) {
    const r = await pedir(`${NO_AR}/emendas/dados/x.csv`, resposta);
    assert.equal(r.daGuardada?.headers.get("cloudflare-cdn-cache-control"), "no-store", nome);
    assert.equal(r.aoVisitante.status, resposta().status, nome);
  }
});

test("só o arquivo aberto passa pela entrada com cache, e vai sem cookie nem autorização", async () => {
  const headers = { cookie: "sessao=1", authorization: "Bearer 1", "accept-language": "pt-BR" };
  for (const method of ["GET", "HEAD"]) {
    const { naGuardada, noSite } = await pedir(`${NO_AR}/emendas/dados/linhas.csv?x=1`, comCache(), { method, headers });
    assert.equal(naGuardada.length, 1, method);
    assert.equal(naGuardada[0].url, `${NO_AR}/emendas/dados/linhas.csv?x=1`);
    assert.equal(naGuardada[0].method, method);
    for (const p of [naGuardada[0], noSite[0]]) assert.deepEqual([...p.headers], [["accept-language", "pt-BR"]]);
  }
  const fora: [string, string][] = [
    ["GET", "/mapa/painel"],
    ["GET", "/emendas"],
    ["GET", "/emendas/dados"],
    ["GET", "/emendas/dados/"],
    ["GET", "/emendas/dados/a/b"],
    ["GET", "/sala/x"],
    ["POST", "/api/leads/ponte-projetos"],
    ["POST", "/emendas/dados/linhas.csv"],
  ];
  for (const [method, caminho] of fora) {
    const { naGuardada, noSite } = await pedir(`${NO_AR}${caminho}`, comCache(), { method, headers });
    assert.equal(naGuardada.length, 0, caminho);
    assert.deepEqual(Object.fromEntries(noSite[0].headers), headers, caminho);
  }
});

test("no endereço de teste, toda resposta pede para não ser indexada; no domínio, vale o que o site disse", async () => {
  const doMapa = { "x-robots-tag": "noindex, nofollow" };
  const casos: [string, () => Response, string | null][] = [
    ["/", () => new Response("x"), null],
    ["/centelha-3-pb", () => Response.redirect(`${NO_AR}/`, 308), null],
    ["/planeje.html", () => new Response("x"), null],
    ["/mapa/brasil/csv", () => new Response("x", { headers: doMapa }), "noindex, nofollow"],
    ["/emendas/dados/linhas-2025.csv", comCache(), null],
    ["/emendas/dados/recorte.csv?periodo=2025", comCache({ "x-robots-tag": "noindex" }), "noindex"],
  ];
  for (const [caminho, resposta, doSite] of casos) {
    const teste = await pedir(`${DE_TESTE}${caminho}`, resposta);
    assert.equal(teste.aoVisitante.headers.get("x-robots-tag"), "noindex, nofollow", caminho);
    assert.equal(teste.aoVisitante.status, resposta().status, caminho);
    if (teste.daGuardada) assert.equal(teste.daGuardada.headers.get("x-robots-tag"), doSite, `${caminho}: o que vai ao cache serve aos dois endereços`);
    const noAr = await pedir(`${NO_AR}${caminho}`, resposta);
    assert.equal(noAr.aoVisitante.headers.get("x-robots-tag"), doSite, caminho);
  }
});

test("a cópia guardada a pedido de um endereço serve ao outro, com o cabeçalho de quem pediu", async () => {
  const casos: [string, () => Response, string | null][] = [
    ["/emendas/dados/linhas-2025.csv", comCache(), null],
    ["/emendas/dados/recorte.csv?periodo=2025", comCache({ "x-robots-tag": "noindex" }), "noindex"],
  ];
  for (const [caminho, resposta, doSite] of casos) {
    const esperado: Record<string, string | null> = { [DE_TESTE]: "noindex, nofollow", [NO_AR]: doSite };
    for (const ordem of [[DE_TESTE, NO_AR], [NO_AR, DE_TESTE]]) {
      const borda = new Map<string, Response>();
      const idas = [];
      for (const endereco of ordem) {
        const { noSite, aoVisitante } = await pedir(endereco + caminho, resposta, undefined, borda);
        idas.push(noSite.length);
        assert.equal(aoVisitante.headers.get("x-robots-tag"), esperado[endereco], `${endereco}${caminho}`);
      }
      assert.deepEqual(idas, [1, 0], "o segundo pedido sai da cópia");
    }
  }
});

test("cada horário chama só a rota dele, com o segredo; horário desconhecido e rota que falha aparecem como erro", async (t) => {
  t.mock.method(console, "log", () => {});
  const disparar = async (cron: string, status = 200) => {
    const pedidos: Request[] = [];
    palco.site = (pedido) => {
      pedidos.push(pedido);
      return new Response("{}", { status });
    };
    await programa.default.scheduled({ cron }, { CRON_SECRET: "segredo" }, {});
    return pedidos.map((p) => [p.method, p.url, p.headers.get("authorization")]);
  };
  assert.deepEqual(await disparar("30 18 * * *"), [["GET", `${NO_AR}/api/oportunidades/sincronizar`, "Bearer segredo"]]);
  assert.deepEqual(await disparar("30 11 * * *"), [["GET", `${NO_AR}/api/agendamento/disparar`, "Bearer segredo"]]);
  assert.deepEqual(await disparar("0 21 * * *"), [["GET", `${NO_AR}/api/rodadas/saude`, "Bearer segredo"]]);
  await assert.rejects(disparar("1 1 * * *"), /nenhum endereço/);
  await assert.rejects(disparar("0 21 * * *", 502), /respondeu 502/);
});

// ================================================================ a configuração

test("só a montagem da Cloudflare fica sem o medidor da Vercel", async () => {
  const doNext = async () => (await carregarComTrocas<{ default: typeof nextConfig }>(new URL("next.config.ts", web), {})).default.env;
  assert.deepEqual(await doNext(), { SITE_NA_CLOUDFLARE: "" });
  await carregarComTrocas(new URL("open-next.config.ts", web), {
    "@opennextjs/cloudflare": "export const defineCloudflareConfig = (c) => c;",
    "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache": "export default {};",
    "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache": "export default {};",
  });
  try {
    assert.deepEqual(await doNext(), { SITE_NA_CLOUDFLARE: "1" });
  } finally {
    delete process.env.SITE_NA_CLOUDFLARE;
  }
});

/** Lê jsonc: tira os comentários de fora dos textos. O arquivo não tem vírgula sobrando. */
const jsonc = (s: string) => JSON.parse(s.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, texto) => texto ?? ""));
const wrangler = jsonc(ler("wrangler.jsonc"));

/** Só dois estados valem: nenhum horário (a Vercel cuida) ou os três, iguais aos do `vercel.json` (a Cloudflare cuida). */
function horariosValem(c: { triggers?: { crons?: string[] } }): boolean {
  const crons = c.triggers?.crons;
  if (!Array.isArray(crons)) return false; // sem a chave, a Cloudflare mantém os horários já publicados
  return crons.length === 0 || JSON.stringify([...crons].sort()) === JSON.stringify(vercel.crons.map((c) => c.schedule).sort());
}

test("os horários da Cloudflare: nenhum, ou os três do vercel.json", () => {
  const tres = vercel.crons.map((c) => c.schedule);
  assert.equal(new Set(tres).size, 3, "cada horário é de uma rota só");
  assert.ok(horariosValem({ triggers: { crons: [] } }));
  assert.ok(horariosValem({ triggers: { crons: [...tres].reverse() } }));
  assert.ok(!horariosValem({}) && !horariosValem({ triggers: {} }));
  assert.ok(!horariosValem({ triggers: { crons: tres.slice(1) } }));
  assert.ok(!horariosValem({ triggers: { crons: [tres[0], tres[1], "1 21 * * *"] } }));
  assert.ok(horariosValem(wrangler), "wrangler.jsonc");
});

test("wrangler.jsonc: cache só na entrada dos arquivos abertos, e registro sem a consulta do endereço", () => {
  assert.deepEqual(wrangler.exports, {
    default: { type: "worker", cache: { enabled: false } },
    ArquivosAbertos: { type: "worker", cache: { enabled: true } },
  });
  assert.equal("cache" in wrangler, false, "a chave geral ligaria o cache no site inteiro");
  assert.deepEqual(wrangler.observability, {
    enabled: true,
    redact_query_string: true, // a busca do Mapa leva na consulta o nome ou o CPF procurado
    logs: { invocation_logs: false },
    traces: { enabled: false },
  });
});

test("os arquivos de /_next/static saem com os seis cabeçalhos de segurança do site, e os mesmos valores", async () => {
  const regra = ler("public/_headers")
    .split(/\r?\n(?=\S)/)
    .find((r) => r.startsWith("/_next/static/*"));
  const linhas = (regra ?? "").split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.trim().split(/:\s*(.*)/).slice(0, 2));
  const geral = (await nextConfig.headers?.())?.find((h) => h.source === "/:path*")?.headers ?? [];
  assert.equal(geral.length, 6);
  const semCache = linhas.filter(([nome]) => nome !== "Cache-Control");
  assert.equal(linhas.length, 7);
  assert.deepEqual(semCache.sort(), geral.map((h) => [h.key, h.value]).sort());
});
