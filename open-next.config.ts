// Adaptador do site para a Cloudflare (OpenNext): onde ficam o cache das páginas e o das etiquetas.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

// Roda antes do `next build`, que recebe este ambiente: o layout deixa de pôr o medidor da Vercel, que aqui não existe.
process.env.SITE_NA_CLOUDFLARE = "1";

export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache, // `unstable_cache` e páginas prontas, no R2
  tagCache: d1NextTagCache, // `revalidatePath`, no D1
});
