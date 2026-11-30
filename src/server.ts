import 'dotenv/config';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';

/**
 * Menyalakan server HTTP: memuat env, merakit aplikasi, lalu listen.
 * Kegagalan startup mencetak error dan menghentikan proses.
 */
async function startServer(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp({ env });

  /** Menutup koneksi Fastify dengan rapi saat menerima sinyal berhenti. */
  const gracefulShutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info(`Menerima ${signal}, menutup server...`);
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Edusales API: http://localhost:${env.PORT}`);
  app.log.info(`Dokumentasi: http://localhost:${env.PORT}/docs`);
  app.log.info(`Pairing WhatsApp: http://localhost:${env.PORT}/pairing`);
  // WhatsApp konek di background setelah server menyala; QR pairing
  // tampil di log dan halaman /pairing (buka di browser lalu pindai).
  void app.whatsapp.start();
}

startServer().catch((err: unknown) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
