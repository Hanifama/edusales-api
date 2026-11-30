// Menjalankan file-file SQL di db/migrations secara berurutan.
// Setiap file dicatat di tabel schema_migrations agar tidak jalan dua kali.
// Usage: npm run db:migrate
import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/** Menjalankan file migrasi yang belum tercatat, berurutan dalam transaksi. */
async function runMigrations() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL belum diisi di .env');
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString });
  // Satu koneksi khusus agar BEGIN/COMMIT selalu di koneksi yang sama.
  const client = await pool.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

    const { rows } = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.filename));

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('tidak ada file migrasi di db/migrations');
      return;
    }

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`lewati (sudah jalan): ${file}`);
        continue;
      }
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf-8');
      console.log(`menjalankan: ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    console.log('migrasi selesai');
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('migrasi gagal:', err.message ?? err);
  process.exit(1);
});
