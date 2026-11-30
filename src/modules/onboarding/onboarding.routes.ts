import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import {
  applicationSummarySchema,
  channelBodySchema,
  channelSubmissionSchema,
  kycSubmissionSchema,
  kycSubmittedSchema,
  listApplicationsQuerySchema,
  onboardingStatusSchema,
  reviewApplicationSchema,
  reviewResultSchema,
  revisionInfoSchema,
  revisionSubmissionSchema,
} from './onboarding.schemas.js';
import { type OnboardingReviewService } from './onboarding.review.js';
import { type OnboardingService } from './onboarding.service.js';

/** Dependensi rute onboarding yang disuntik dari aplikasi. */
export interface OnboardingRouteDeps {
  onboardingService: OnboardingService;
  reviewService: OnboardingReviewService;
}

/**
 * Membuat plugin rute onboarding (ajukan KYC, status, info revisi,
 * kirim revisi). Semua milik user login sendiri.
 */
export function createOnboardingRoutes(deps: OnboardingRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();
    const auth = { onRequest: [app.authenticate] };
    const hrdOnly = { onRequest: [app.requireRoles('hrd', 'mis_admin')] };
    const bearer = { security: [{ bearerAuth: [] }] };

    routes.post(
      '/channel',
      {
        ...auth,
        schema: {
          tags: ['onboarding'],
          summary: 'Simpan pilihan channel + wilayah',
          description:
            'Tahap draft: channel FL/OL/HY + slug wilayah; menimpa pilihan ' +
            'lama bila ada. Dipakai di: ChannelScreen.',
          ...bearer,
          body: channelSubmissionSchema,
          response: {
            200: successEnvelopeSchema(channelBodySchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const channel = await deps.onboardingService.saveChannel(request.user.sub, request.body);
        return successEnvelope('Pilihan channel tersimpan.', channel);
      },
    );

    routes.post(
      '/kyc',
      {
        ...auth,
        schema: {
          tags: ['onboarding'],
          summary: 'Ajukan verifikasi KYC',
          description:
            'Data diri + NIK + foto KTP/selfie (URL upload) + rekening. HP ' +
            'wajib terverifikasi; satu pengajuan per user; idempotent per ' +
            'clientRequestId. Dipakai di: KycScreen.',
          ...bearer,
          body: kycSubmissionSchema,
          response: {
            201: successEnvelopeSchema(kycSubmittedSchema),
            200: successEnvelopeSchema(kycSubmittedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.onboardingService.submitKyc(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Pengajuan berhasil dikirim.', result));
      },
    );

    routes.get(
      '/status',
      {
        ...auth,
        schema: {
          tags: ['onboarding'],
          summary: 'Status pendaftaran + checklist',
          description:
            'Status, catatan HRD, channel/wilayah, dan checklist 6 item. ' +
            'Dipakai di: OnboardingStatusScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(onboardingStatusSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const status = await deps.onboardingService.getOnboardingStatus(request.user.sub);
        return successEnvelope('Status pendaftaran berhasil dimuat.', status);
      },
    );

    routes.get(
      '/revision',
      {
        ...auth,
        schema: {
          tags: ['onboarding'],
          summary: 'Info revisi untuk form perbaikan',
          description:
            'Bagian yang diminta, masalah per bagian, riwayat versi, dan ' +
            'nilai sebelumnya (tanpa foto). Hanya saat needs_revision. ' +
            'Dipakai di: RevisionScreen.',
          ...bearer,
          response: {
            200: successEnvelopeSchema(revisionInfoSchema),
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const info = await deps.onboardingService.getRevisionInfo(request.user.sub);
        return successEnvelope('Info revisi berhasil dimuat.', info);
      },
    );

    routes.post(
      '/revision',
      {
        ...auth,
        schema: {
          tags: ['onboarding'],
          summary: 'Kirim ulang perbaikan KYC',
          description:
            'Hanya saat needs_revision dan hanya bagian yang diminta; foto ' +
            'wajib upload ulang; versi +1. Idempotent per clientRequestId. ' +
            'Dipakai di: RevisionScreen.',
          ...bearer,
          body: revisionSubmissionSchema,
          response: {
            201: successEnvelopeSchema(kycSubmittedSchema),
            200: successEnvelopeSchema(kycSubmittedSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const result = await deps.onboardingService.submitRevision(request.user.sub, request.body);
        return reply
          .code(result.created ? 201 : 200)
          .send(successEnvelope('Perbaikan berhasil dikirim.', result));
      },
    );

    routes.get(
      '/applications',
      {
        ...hrdOnly,
        schema: {
          tags: ['onboarding'],
          summary: 'Antrean pengajuan KYC (HRD)',
          description:
            'Daftar pengajuan + channel/wilayah pemohon, terlama dulu. ' +
            'Dipakai di: konsol HRD/web, bukan aplikasi mobile.',
          ...bearer,
          querystring: listApplicationsQuerySchema,
          response: {
            200: successEnvelopeSchema(z.array(applicationSummarySchema)),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { items, pagination } = await deps.reviewService.listApplications(
          request.query,
          request.user.roles,
        );
        return successEnvelope('Antrean pengajuan berhasil dimuat.', items, pagination);
      },
    );

    routes.post(
      '/applications/:userId/review',
      {
        ...hrdOnly,
        schema: {
          tags: ['onboarding'],
          summary: 'Putuskan pengajuan KYC (HRD)',
          description:
            'Approved sekaligus mengaktivasi sales: profil resmi, role sales, ' +
            'dan kode sales diterbitkan (retry-safe). Dipakai di: konsol ' +
            'HRD/web, bukan aplikasi mobile.',
          ...bearer,
          params: z.object({ userId: z.string().min(1, 'userId wajib diisi') }),
          body: reviewApplicationSchema,
          response: {
            200: successEnvelopeSchema(reviewResultSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const result = await deps.reviewService.reviewApplication(
          request.params.userId,
          request.user.sub,
          request.user.roles,
          request.body,
        );
        return successEnvelope('Keputusan HRD tersimpan.', result);
      },
    );
  };
}
