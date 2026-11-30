import fp from 'fastify-plugin';
import { UnauthorizedError } from '../shared/errors.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Penjaga header x-notif-key untuk endpoint notifikasi. */
    requireNotifKey: () => (
      request: import('fastify').FastifyRequest,
    ) => Promise<void>;
  }
}

export interface NotifKeyPluginOptions {
  /** Kunci yang dibandingkan dengan header x-notif-key. */
  apiKey: string;
}

/**
 * Mendaftarkan penjaga kunci notifikasi: menolak 401 bila header
 * x-notif-key absen atau tidak cocok dengan env NOTIF_KEY.
 */
export const notifKeyPlugin = fp<NotifKeyPluginOptions>(async (app, opts) => {
  app.decorate('requireNotifKey', () => async (request) => {
    const provided = request.headers['x-notif-key'];
    if (typeof provided !== 'string' || provided !== opts.apiKey) {
      throw new UnauthorizedError('Notif Key tidak valid');
    }
  });
});
