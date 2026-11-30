// Menjalankan file-file SQL di db/seeds secara berurutan.
// File seed wajib idempotent (pakai ON CONFLICT DO NOTHING) agar aman
// dijalankan berulang. Usage: npm run db:seed
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const SEEDS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'seeds');

/** Menjalankan semua file seed berurutan; aman diulang karena idempotent. */
async function runSeeds() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL belum diisi di .env');
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString });
  // Satu koneksi khusus agar BEGIN/COMMIT selalu di koneksi yang sama.
  const client = await pool.connect();
  try {
    const files = (await readdir(SEEDS_DIR))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('tidak ada file seed di db/seeds');
      return;
    }

    for (const file of files) {
      const sql = await readFile(path.join(SEEDS_DIR, file), 'utf-8');
      console.log(`menjalankan seed: ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    console.log('seed selesai');
  } finally {
    client.release();
    await pool.end();
  }
}

runSeeds().catch((err) => {
  console.error('seed gagal:', err.message ?? err);
  process.exit(1);
});
