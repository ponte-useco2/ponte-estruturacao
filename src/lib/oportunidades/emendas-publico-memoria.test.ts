/**
 * O que a instância guarda quando lê os arquivos abertos do portal das emendas (03/12/2026). Duas mudanças se encontram na
 * mesma memória: a da falha guardada por 2 minutos com o disjuntor (24/11, contra a sobrecarga do banco) e a de não guardar
 * as páginas do arquivo (a instância da Cloudflare tem 128 MB). Aqui roda o leitor de verdade, com o banco e o cache comum
 * trocados por imitações, e o relógio na mão.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarComTrocas } from "./carregar-com-trocas.ts";

type Leitor = { lerArquivoDoAno: (ano: number, receber: () => void) => Promise<{ estado: string }> };
type Imitacao = { chamadas: string[]; consultas: string[]; responder: () => { data: unknown; error: { message: string; code: string } | null } };
const palco = globalThis as unknown as { imitacao: Imitacao };

const TROCAS = {
  "@/lib/supabase-auth": `
    export const authConfigurada = () => true;
    export const clienteServidor = () => ({ rpc(funcao) {
      const pedido = { select: () => pedido, order: () => pedido, range: () => pedido, abortSignal: async () => {
        globalThis.imitacao.chamadas.push(funcao);
        return funcao === "emd_pub_execucao" ? { data: [{ id: 1 }], error: null } : globalThis.imitacao.responder();
      } };
      return pedido;
    } });`,
  "./cache-dados.server": `
    export const camadaDoCacheDeDados = ({ leitor }) => ({ async obter(chave, carregar) {
      globalThis.imitacao.consultas.push(leitor);
      return { valor: await carregar(), desde: Date.now() };
    } });`,
};
const FALHA = () => ({ data: null, error: { message: "tempo esgotado", code: "57014" } });

/** O leitor recém-carregado, com o relógio parado em zero, e as contagens. */
async function montar(t: { after: (f: () => void) => void; mock: { method: (o: object, n: string, f: () => void) => unknown } }) {
  const agoraDeVerdade = Date.now;
  let agora = 1_800_000_000_000;
  Date.now = () => agora;
  t.after(() => void (Date.now = agoraDeVerdade));
  t.mock.method(console, "error", () => {});
  const i: Imitacao = (palco.imitacao = { chamadas: [], consultas: [], responder: FALHA });
  const { lerArquivoDoAno } = await carregarComTrocas<Leitor>(new URL("./emendas-publico.server.ts", import.meta.url), TROCAS);
  return {
    i,
    andar: (segundos: number) => void (agora += segundos * 1000),
    ler: async (ano: number) => (await lerArquivoDoAno(ano, () => {})).estado,
    noBanco: () => i.chamadas.filter((f) => f === "emd_pub_linhas").length,
    noCacheComum: () => i.consultas.filter((l) => l === "emendas-publico-arquivo").length,
  };
}

test("cinco falhas em um minuto poupam o banco por dois", async (t) => {
  const p = await montar(t);
  for (const ano of [2020, 2021, 2022, 2023, 2024]) {
    assert.equal(await p.ler(ano), "falha");
    p.andar(5);
  }
  assert.equal(p.noBanco(), 5);
  assert.equal(await p.ler(2025), "falha", "a sexta leitura, de outra chave, sai como falha");
  assert.equal(p.noBanco(), 5, "e não vai ao banco");
  p.andar(121);
  await p.ler(2026);
  assert.equal(p.noBanco(), 6, "passados dois minutos, o banco volta a ser lido");
});

test("a página que falhou fica dois minutos na instância, e não volta ao banco a cada visita", async (t) => {
  const p = await montar(t);
  await p.ler(2025);
  p.andar(119);
  assert.equal(await p.ler(2025), "falha");
  assert.equal(p.noBanco(), 1, "119 s depois, a falha ainda está guardada");
  p.andar(2);
  await p.ler(2025);
  assert.equal(p.noBanco(), 2, "121 s depois, lê de novo");
});

test("a página que deu certo não fica na instância: quem guarda é o cache comum", async (t) => {
  const p = await montar(t);
  p.i.responder = () => ({ data: [], error: null });
  assert.equal(await p.ler(2025), "ok");
  assert.equal(await p.ler(2025), "ok");
  assert.equal(p.noCacheComum(), 2);
});
