import fastifyJwt from '@fastify/jwt';
import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { ForbiddenError, UnauthorizedError } from '../shared/errors.js';

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRoles: (
      ...allowed: string[]
    ) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload:
      | { sub: string; email: string; roles: string[] }
      | { sub: string; purpose: string };
    user: {
      sub: string;
      email: string;
      roles: string[];
      purpose?: string;
      iat: number;
      exp: number;
    };
  }
}

export interface JwtPluginOptions {
  /** Kunci HMAC penanda tangan token. */
  secret: string;
  /** Masa berlaku token, misal "7d", "12h", atau "15m". */
  expiresIn: string;
}

/**
 * Mendaftarkan @fastify/jwt dan decorator `authenticate` sebagai guard
 * rute yang mewajibkan login.
 */
export const jwtPlugin = fp<JwtPluginOptions>(async (app, opts) => {
  await app.register(fastifyJwt, {
    secret: opts.secret,
    sign: { expiresIn: opts.expiresIn },
  });

  // Guard reusable: pasang sebagai onRequest di rute yang butuh login.
  // Token reset password tidak boleh dipakai sebagai token login.
  app.decorate('authenticate', async (request: FastifyRequest) => {
    try {
      await request.jwtVerify();
    } catch {
      throw new UnauthorizedError('Token tidak valid atau kedaluwarsa');
    }
    if (request.user.purpose !== undefined) {
      throw new UnauthorizedError('Token tidak valid atau kedaluwarsa');
    }
  });

  // Guard role: verifikasi token lalu menolak bila user tidak punya
  // satu pun role yang diizinkan. Dipakai mandiri tanpa authenticate.
  app.decorate('requireRoles', (...allowed: string[]) => {
    return async (request: FastifyRequest) => {
      try {
        await request.jwtVerify();
      } catch {
        throw new UnauthorizedError('Token tidak valid atau kedaluwarsa');
      }
      const roles = request.user?.roles;
      if (!Array.isArray(roles) || !allowed.some((role) => roles.includes(role))) {
        throw new ForbiddenError();
      }
    };
  });
});
