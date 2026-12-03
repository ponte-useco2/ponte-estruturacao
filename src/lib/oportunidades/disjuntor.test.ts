import { test } from "node:test";
import assert from "node:assert/strict";
import { criarDisjuntor } from "./disjuntor.ts";

function relogio(inicio = 0) {
  let t = inicio;
  return { agora: () => t, andar: (ms: number) => (t += ms) };
}

test("disjuntor: abre na falha que completa o limite dentro da janela, e avisa uma vez", () => {
  const r = relogio();
  let avisos = 0;
  const d = criarDisjuntor({ limite: 3, janelaMs: 60_000, abertoMs: 120_000, agora: r.agora, aoAbrir: () => (avisos += 1) });
  d.falhou();
  r.andar(10_000);
  d.falhou();
  assert.equal(d.aberto(), false, "duas falhas não bastam");
  r.andar(10_000);
  d.falhou();
  assert.equal(d.aberto(), true, "a terceira dentro do minuto abre");
  d.falhou();
  assert.equal(avisos, 1, "falha com o disjuntor aberto não reabre nem avisa de novo");
});

test("disjuntor: falhas espaçadas além da janela não abrem", () => {
  const r = relogio();
  const d = criarDisjuntor({ limite: 3, janelaMs: 60_000, abertoMs: 120_000, agora: r.agora });
  for (let i = 0; i < 10; i += 1) {
    d.falhou();
    r.andar(31_000);
  }
  assert.equal(d.aberto(), false, "nunca três falhas no mesmo minuto");
});

test("disjuntor: fecha sozinho no fim do prazo e recomeça a contagem do zero", () => {
  const r = relogio();
  const d = criarDisjuntor({ limite: 2, janelaMs: 60_000, abertoMs: 120_000, agora: r.agora });
  d.falhou();
  d.falhou();
  assert.equal(d.aberto(), true);
  r.andar(119_999);
  assert.equal(d.aberto(), true, "ainda dentro dos dois minutos");
  r.andar(1);
  assert.equal(d.aberto(), false, "fechou");
  d.falhou();
  assert.equal(d.aberto(), false, "a contagem recomeçou: uma falha só");
});
