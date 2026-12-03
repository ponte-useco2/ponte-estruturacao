/**
 * Disjuntor de leituras do banco (24/11/2026). Nasceu da sobrecarga de 20–21/11/2026: o portal público das emendas
 * levou ondas de ~20 mil chamadas por hora às funções `emd_pub_*` (provável robô andando pelos filtros, ordens e
 * páginas de `/emendas/registros`). Cada combinação era uma chave nova no cache, então ia ao banco; o banco (~1 GB de
 * memória) passou a estourar o tempo, e como a falha não ficava guardada, cada visita seguinte repetia a consulta
 * pesada — a espiral, que derrubou também as leituras de outros serviços no mesmo banco.
 *
 * A regra: `limite` falhas dentro de `janelaMs` abrem o disjuntor por `abertoMs`. Aberto, quem chama devolve "falha" sem
 * ir ao banco; o que já está na memória ou no cache comum continua saindo, porque o disjuntor só é consultado na hora
 * de LER do banco. Fecha sozinho ao fim do prazo, e a próxima leitura tenta de novo.
 *
 * Vale só para a instância do servidor em que roda (cada instância tem o seu): não há estado comum, de propósito —
 * o objetivo é aliviar o banco, e uma instância que se protege já alivia a sua parte.
 */
export interface Disjuntor {
  /** Está aberto agora? (Aberto = não ir ao banco.) */
  aberto(): boolean;
  /** Registra uma falha de leitura; pode abrir o disjuntor. */
  falhou(): void;
}

export function criarDisjuntor(o: {
  limite: number;
  janelaMs: number;
  abertoMs: number;
  agora?: () => number;
  /** Avisado uma vez a cada abertura (para o log não repetir a mesma frase a cada visita). */
  aoAbrir?: () => void;
}): Disjuntor {
  const agora = o.agora ?? Date.now;
  let falhas: number[] = [];
  let abertoAte = 0;
  return {
    aberto: () => agora() < abertoAte,
    falhou() {
      const t = agora();
      if (t < abertoAte) return;
      falhas = falhas.filter((x) => t - x < o.janelaMs);
      falhas.push(t);
      if (falhas.length >= o.limite) {
        abertoAte = t + o.abertoMs;
        falhas = [];
        o.aoAbrir?.();
      }
    },
  };
}
