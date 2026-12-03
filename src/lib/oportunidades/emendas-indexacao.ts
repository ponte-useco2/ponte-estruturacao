/**
 * Indexação das páginas do portal das emendas (24/11/2026), depois da sobrecarga de 20–21/11/2026 (ver `disjuntor.ts`).
 *
 * O recorte mora no endereço (filtro, ordem, página, período): cada combinação é uma página nova, e um robô que segue
 * links não acaba nunca. Três defesas, de fora para dentro: o `robots.ts` fecha as variantes com consulta; os links de
 * filtro, ordem, período e página levam `rel="nofollow"`; e a página com consulta diz `noindex, nofollow` e aponta o
 * endereço canônico sem consulta. Só a terceira mora aqui.
 *
 * O canônico também corrige o herdado do `layout.tsx` de `/emendas`, que punha `/emendas` como canônico de toda página
 * do portal (a ficha de um município dizia ao buscador que era cópia da página inicial).
 */
import type { Metadata } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ponteprojetos.com.br";

type Consulta = Record<string, string | string[] | undefined>;

/** Há algum parâmetro de verdade no endereço? (O Next entrega a chave com `undefined` quando ela não veio.) */
export function temConsulta(sp: Consulta): boolean {
  return Object.values(sp).some((v) => v !== undefined);
}

/** O canônico (sem consulta) e, quando o endereço traz recorte, `noindex, nofollow`. */
export function indexacaoDoRecorte(caminho: string, sp: Consulta): Pick<Metadata, "alternates" | "robots"> {
  return {
    alternates: { canonical: `${SITE_URL}${caminho}` },
    ...(temConsulta(sp) ? { robots: { index: false, follow: false } } : {}),
  };
}

/** Só o canônico: a página com consulta é a mesma (ex.: a ficha da emenda com a volta `de`), e continua indexável. */
export function canonico(caminho: string): Pick<Metadata, "alternates"> {
  return { alternates: { canonical: `${SITE_URL}${caminho}` } };
}
