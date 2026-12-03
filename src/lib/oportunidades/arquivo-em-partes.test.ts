/** O arquivo montado página a página tem de ser, byte a byte, o que as funções de sempre escrevem com todas as linhas juntas. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarArquivo, emPartes } from "./arquivo-em-partes.ts";
import { DICIONARIO_LINHAS, csvDe, jsonDe, metadados, type LinhaPublica, type Metadados } from "./emendas-publico.ts";

const linhas = Array.from({ length: 2345 }, (_, i) => ({
  codigo: `2024${String(i).padStart(8, "0")}`,
  linha: i + 1,
  objeto: i % 7 ? `Ação nº ${i}; órgão “tal” \r\n linha 2` : "=SOMA(A1)",
  previsto: i % 5 ? i * 1234.5 : null,
  pago: i / 3,
  no_catalogo: i % 2 === 0,
})) as unknown as LinhaPublica[];
const meta = metadados({ titulo: "t", descricao: "d", execucao: { dadoAte: "2026-10-30" }, geradoEm: "2026-11-17", site: "https://x", total: linhas.length });
const texto = {
  csv: (l: readonly LinhaPublica[]) => csvDe(DICIONARIO_LINHAS, l),
  json: (l: readonly LinhaPublica[], m: Metadados) => jsonDe(DICIONARIO_LINHAS, l, m),
};
const juntar = (p: readonly Uint8Array[]) => Buffer.concat(p);

for (const formato of ["csv", "json"] as const)
  for (const [nome, tamanho, quantas] of [["nenhuma linha", 1000, 0], ["uma página", 1000, 999], ["várias páginas", 1000, linhas.length], ["uma página vazia no meio", 0, 20]] as const)
    test(`${formato}, ${nome}: igual ao arquivo inteiro`, () => {
      const todas = linhas.slice(0, quantas);
      const a = criarArquivo<LinhaPublica, Metadados>(formato, texto[formato]);
      if (tamanho) for (let i = 0; i < todas.length; i += tamanho) a.pagina(todas.slice(i, i + tamanho));
      else for (const parte of [todas.slice(0, 5), [], todas.slice(5)]) a.pagina(parte);
      const inteiro = Buffer.from(texto[formato](todas, meta), "utf-8");
      assert.ok(juntar(a.fechar(meta)).equals(inteiro));
      assert.equal(a.linhas(), quantas);
    });

test("a resposta sai em pedaços de até 256 kB, na ordem, e solta cada parte depois de mandar", async () => {
  const partes = [300_000, 5, 0, 256 * 1024, 700_001].map((n, i) => new Uint8Array(n).fill(i + 1));
  const inteiro = juntar(partes);
  const chegou: Uint8Array[] = [];
  for await (const x of emPartes(partes) as unknown as AsyncIterable<Uint8Array>) chegou.push(x);
  assert.ok(juntar(chegou).equals(inteiro));
  assert.ok(chegou.every((x) => x.length > 0 && x.length <= 256 * 1024));
  assert.equal(partes.length, 0);
});
