/**
 * O arquivo de dados montado página a página (02/12/2026). Cada página de mil linhas vira bytes e é solta. Antes, as
 * linhas, o texto inteiro e os bytes ficavam juntos na memória, e o arquivo completo das emendas (22 mil linhas, ~15 MB)
 * passava dos 128 MB que uma instância da Cloudflare tem.
 *
 * O resultado é, byte a byte, o de `texto` com todas as linhas de uma vez: cada página passa pela mesma função, e daqui
 * só sai o miolo. Por isso `texto` tem de terminar nas linhas (CSV) ou em `"linhas":[…]}` (JSON, com as linhas por último).
 * Continua tudo ou nada: quem chama só responde depois da última página.
 */
export interface ArquivoEmPartes<T, M> {
  /** Junta uma página, na ordem. */
  pagina(linhas: readonly T[]): void;
  /** Quantas linhas já entraram (o total do JSON). */
  linhas(): number;
  /** O arquivo pronto, com o começo escrito agora, porque o JSON leva o total. */
  fechar(meta: M): Uint8Array[];
}

export function criarArquivo<T, M>(formato: "csv" | "json", texto: (linhas: readonly T[], meta: M) => string): ArquivoEmPartes<T, M> {
  const codificar = new TextEncoder();
  const fim = formato === "json" ? "]}" : "";
  const modelo = {} as M; // os metadados ficam antes das linhas: na página, só servem para saber onde o miolo começa
  const comeco = texto([], modelo).length - fim.length;
  const miolo: Uint8Array[] = [];
  let linhas = 0;
  return {
    pagina(pagina) {
      if (pagina.length === 0) return;
      const t = texto(pagina, modelo);
      miolo.push(codificar.encode((formato === "json" && linhas > 0 ? "," : "") + t.slice(comeco, t.length - fim.length)));
      linhas += pagina.length;
    },
    linhas: () => linhas,
    fechar(meta) {
      const t = texto([], meta);
      return [codificar.encode(t.slice(0, t.length - fim.length)), ...miolo, codificar.encode(fim)];
    },
  };
}

const PARTE = 256 * 1024;

/** O corpo em pedaços de até 256 kB. Cada parte sai da lista quando começa a ser mandada, e a memória dela volta logo. */
export function emPartes(partes: Uint8Array[]): ReadableStream<Uint8Array> {
  let atual = new Uint8Array(0);
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controle) {
      while (i >= atual.length) {
        const proxima = partes.shift();
        if (!proxima) {
          controle.close();
          return;
        }
        atual = proxima as Uint8Array<ArrayBuffer>;
        i = 0;
      }
      controle.enqueue(atual.subarray(i, i + PARTE));
      i += PARTE;
    },
  });
}
