import { readFile } from 'node:fs/promises';
import type { FastifyPluginAsync } from 'fastify';

// Relatif terhadap file ini: sama-sama 3 level dari root project,
// baik saat dev (src/...) maupun produksi (dist/...).
const LANDING_PATH = new URL('../../../public/index.html', import.meta.url);

/** Mendaftarkan rute root yang menyajikan landing page HTML. */
export const landingRoutes: FastifyPluginAsync = async (app) => {
  // Dibaca sekali saat startup lalu di-cache di memori.
  const html = await readFile(LANDING_PATH, 'utf-8');

  app.get('/', { schema: { hide: true } }, (_request, reply) => {
    return reply.type('text/html; charset=utf-8').send(html);
  });
};
