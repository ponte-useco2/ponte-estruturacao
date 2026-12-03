import { test } from "node:test";
import assert from "node:assert/strict";
import { canonico, indexacaoDoRecorte, temConsulta } from "./emendas-indexacao.ts";

test("indexação: sem consulta, só o canônico (a página continua indexável)", () => {
  const m = indexacaoDoRecorte("/emendas/registros", {});
  assert.match(String(m.alternates?.canonical), /\/emendas\/registros$/);
  assert.equal(m.robots, undefined);
});

test("indexação: com recorte no endereço, noindex e nofollow, e o canônico sem a consulta", () => {
  const m = indexacaoDoRecorte("/emendas/registros", { canal: "pix", ordem: "-realizado", pagina: "3" });
  assert.deepEqual(m.robots, { index: false, follow: false });
  assert.match(String(m.alternates?.canonical), /\/emendas\/registros$/, "o canônico não leva a consulta");
});

test("indexação: chave que o Next entrega como undefined não conta como consulta", () => {
  assert.equal(temConsulta({ canal: undefined }), false);
  assert.equal(temConsulta({ q: "" }), true, "parâmetro vazio existe: a página redireciona e não deve ser indexada");
});

test("indexação: a ficha só declara o canônico", () => {
  const m = canonico("/emendas/emenda/202612340001");
  assert.match(String(m.alternates?.canonical), /\/emendas\/emenda\/202612340001$/);
  assert.equal("robots" in m, false);
});
