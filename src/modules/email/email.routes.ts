import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { sendEmailResultSchema, sendEmailSchema } from './email.schemas.js';
import { type EmailService } from './email.service.js';

/** Dependensi rute email yang disuntik dari aplikasi. */
export interface EmailRouteDeps {
  emailService: EmailService;
}

/** Membuat plugin rute email generik (kunci notif, bukan JWT). */
export function createEmailRoutes(deps: EmailRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.post(
      '/send',
      {
        onRequest: [app.requireNotifKey()],
        schema: {
          tags: ['email'],
          summary: 'Kirim email generik via SMTP',
          description:
            'JSON: to, subject, text dan/atau html. Tanpa SMTP terkonfigurasi ' +
            'email hanya dicatat log (devLogged). Dipakai di: ops/debug; OTP ' +
            'aplikasi memanggil service langsung.',
          security: [{ bearerAuth: [] }],
          body: sendEmailSchema,
          response: {
            201: successEnvelopeSchema(sendEmailResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            503: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.emailService.sendEmail(
          request.body.to,
          request.body.subject,
          request.body.text,
          request.body.html,
        );
        return reply.code(201).send(successEnvelope('Email berhasil dikirim.', result));
      },
    );
  };
}
