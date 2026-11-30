import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  acceptAgreementSchema,
  agreementResponseSchema,
  listModulesQuerySchema,
  moduleProgressSchema,
  quizAttemptResponseSchema,
  quizAttemptSchema,
  trainingModuleDetailSchema,
  trainingModuleSchema,
} from './training.schemas.js';
import { type TrainingService } from './training.service.js';

/** Dependensi rute training yang disuntik dari aplikasi. */
export interface TrainingRouteDeps {
  trainingService: TrainingService;
}

/** Membuat plugin rute training (modul, kuis, perjanjian). */
export function createTrainingRoutes(deps: TrainingRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const bearer = { security: [{ bearerAuth: [] }] };
    const moduleParams = z.object({ id: z.string().min(1, 'id wajib diisi') });

    routes.get(
      '/modules',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Daftar modul training + progres',
          description:
            'Modul aktif + filter kategori + status/best-score milik sales. ' +
            'Dipakai di: TrainingCenterScreen.',
          ...bearer,
          querystring: listModulesQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(trainingModuleSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const modules = await deps.trainingService.listModules(
          request.query.category === 'all' ? undefined : request.query.category,
          request.user.sub,
        );
        return successEnvelope('Daftar modul berhasil dimuat.', modules);
      },
    );

    routes.get(
      '/modules/:id',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Detail modul: materi + soal + progres',
          description:
            'Section materi + soal tanpa kunci jawaban + progres. Dipakai ' +
            'di: TrainingMaterialScreen, TrainingQuizScreen.',
          ...bearer,
          params: moduleParams,
          response: {
            200: successEnvelopeSchema(trainingModuleDetailSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const module = await deps.trainingService.getModuleDetail(request.params.id, request.user.sub);
        return successEnvelope('Detail modul berhasil dimuat.', module);
      },
    );

    routes.post(
      '/modules/:id/read',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Tandai materi selesai dibaca',
          description:
            'Idempotent; membuka kunci kuis modul. Dipakai di: ' +
            'TrainingMaterialScreen.',
          ...bearer,
          params: moduleParams,
          response: {
            200: successEnvelopeSchema(moduleProgressSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const progress = await deps.trainingService.markMaterialRead(request.params.id, request.user.sub);
        return successEnvelope('Materi ditandai selesai dibaca.', progress);
      },
    );

    routes.post(
      '/modules/:id/quiz-attempts',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Kirim jawaban kuis (dinilai server)',
          description:
            'Jawaban sejumlah soal; respons membawa nilai + pembahasan per ' +
            'soal. Dipakai di: TrainingQuizScreen.',
          ...bearer,
          params: moduleParams,
          body: quizAttemptSchema,
          response: {
            201: successEnvelopeSchema(quizAttemptResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.trainingService.submitQuizAttempt(
          request.params.id,
          request.user.sub,
          request.body,
        );
        return reply.code(201).send(successEnvelope('Jawaban berhasil dinilai.', result));
      },
    );

    routes.get(
      '/modules/:id/quiz-attempts',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Riwayat attempt kuis + pembahasan',
          description:
            '20 attempt terbaru dulu untuk menampilkan ulang layar hasil. ' +
            'Dipakai di: TrainingQuizScreen.',
          ...bearer,
          params: moduleParams,
          response: {
            200: successEnvelopeSchema(z.array(quizAttemptResponseSchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const attempts = await deps.trainingService.listQuizAttempts(
          request.params.id,
          request.user.sub,
        );
        return successEnvelope('Riwayat attempt berhasil dimuat.', attempts);
      },
    );

    routes.get(
      '/agreement',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Perjanjian aktif + status penerimaan',
          description:
            'Naskah + klausul + penerimaan milik sales (bila sudah setuju). ' +
            'Dipakai di: PartnershipAgreementScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(agreementResponseSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const agreement = await deps.trainingService.getAgreement(request.user.sub);
        return successEnvelope('Perjanjian berhasil dimuat.', agreement);
      },
    );

    routes.post(
      '/agreement/accept',
      {
        ...auth,
        schema: {
          tags: ['training'],
          summary: 'Setujui perjanjian aktif',
          description:
            'Idempotent per sales + versi; kode bukti AGR- unik. Dipakai ' +
            'di: PartnershipAgreementScreen.',
          ...bearer,
          body: acceptAgreementSchema,
          response: {
            201: successEnvelopeSchema(
              z.object({
                version: z.string(),
                acceptedAt: z.string(),
                receiptCode: z.string(),
                salesName: z.string(),
                salesCode: z.string(),
                created: z.boolean(),
              }),
            ),
            200: successEnvelopeSchema(
              z.object({
                version: z.string(),
                acceptedAt: z.string(),
                receiptCode: z.string(),
                salesName: z.string(),
                salesCode: z.string(),
                created: z.boolean(),
              }),
            ),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.trainingService.acceptAgreement(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Perjanjian berhasil disetujui.', result));
      },
    );
  };
}
