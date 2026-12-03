/**
 * Só para teste: carrega um módulo de verdade, e não o texto dele, trocando por uma imitação cada dependência que pede
 * pacote instalado, banco ou montagem. Os testes do portão rodam sem `node_modules`.
 *
 * - `trocas`: o nome como está escrito no `import` e o código JavaScript que entra no lugar.
 * - O `import` sem extensão (`./memoria`), que só o Next resolve, vira o arquivo `.ts`.
 * - Cada chamada devolve um módulo novo, com a memória dele vazia.
 */
import fs from "node:fs";
import * as modulo from "node:module";

type Resolvido = { url: string; shortCircuit?: boolean };
type Resolver = (nome: string, contexto: { parentURL?: string }, seguinte: (nome: string) => Resolvido) => Resolvido;
// O `registerHooks` existe no Node 24, o do portão, e ainda não está nos tipos que o projeto usa.
const { registerHooks } = modulo as unknown as { registerHooks: (o: { resolve: Resolver }) => { deregister: () => void } };

let vez = 0;
export async function carregarComTrocas<T>(arquivo: URL, trocas: Record<string, string>): Promise<T> {
  const gancho = registerHooks({
    resolve(nome, contexto, seguinte) {
      if (nome in trocas) return { url: `data:text/javascript,${encodeURIComponent(trocas[nome])}`, shortCircuit: true };
      if (/^\.\.?\//.test(nome) && contexto.parentURL?.startsWith("file:")) {
        const ts = new URL(`${nome}.ts`, contexto.parentURL);
        if (fs.existsSync(ts)) return { url: ts.href, shortCircuit: true };
      }
      return seguinte(nome);
    },
  });
  try {
    return (await import(`${arquivo.href}?vez=${(vez += 1)}`)) as T;
  } finally {
    gancho.deregister();
  }
}
