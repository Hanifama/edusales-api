import fp from 'fastify-plugin';
import { Pool } from 'pg';

declare module 'fastify' {
  interface FastifyInstance {
    pg: Pool;
  }
}

export interface PostgresPluginOptions {
  /** Connection string Postgres, misal postgresql://user:pass@localhost:5432/db. */
  connectionString: string;
}

/**
 * Membuat pool koneksi Postgres, mengecek koneksi saat startup,
 * dan mendaftarkannya sebagai decorator `app.pg`.
 */
export const postgresPlugin = fp<PostgresPluginOptions>(async (app, opts) => {
  const pool = new Pool({ connectionString: opts.connectionString });

  pool.on('error', (err: Error) => {
    app.log.error({ err }, 'Postgres pool error');
  });

  // Gagal cepat saat startup kalau database tidak bisa dihubungi.
  await pool.query('SELECT 1');

  app.decorate('pg', pool);

  app.addHook('onClose', async () => {
    await pool.end();
  });
});
