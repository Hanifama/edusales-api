import type { FastifyPluginAsync } from 'fastify';
import { type ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  emptyDataEnvelopeSchema,
  errorEnvelopeSchema,
  successEnvelope,
  successEnvelopeSchema,
} from '../../shared/envelope.js';
import { UnauthorizedError } from '../../shared/errors.js';
import type { GoogleVerifier } from './auth.google.js';
import type { SessionService } from './auth.session.js';
import {
  authResponseSchema,
  forgotPasswordResponseSchema,
  forgotPasswordSchema,
  googleLoginSchema,
  leanRegisterSchema,
  loginSchema,
  meResponseSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  resetTokenResponseSchema,
  sessionResponseSchema,
  submitPhoneSchema,
  verifyEmailOtpSchema,
  verifyOtpSchema,
  verifyResetOtpSchema,
} from './auth.schemas.js';
import { type AuthService, toPublicUser } from './auth.service.js';

export interface AuthRouteDeps {
  authService: AuthService;
  google: GoogleVerifier;
  sessionService: SessionService;
}

/**
 * Membuat plugin rute auth (register, login, me, google) dengan
 * service dan verifier Google yang disuntik lewat dependensi.
 */
export function createAuthRoutes(deps: AuthRouteDeps): FastifyPluginAsync {
  return async (app) => {
    const routes = app.withTypeProvider<ZodTypeProvider>();

    routes.post(
      '/register',
      {
        schema: {
          tags: ['auth'],
          summary: 'Registrasi pengguna baru',
          description:
            'Registrasi data lengkap (nama, email, username, HP, password). ' +
            'Daftar ulang kontak yang sama selagi belum terverifikasi mengirim ' +
            'ulang OTP (200) alih-alih 409. Dipakai di: RegisterScreen ' +
            '(jalur lengkap; aplikasi utama memakai POST /register/identifier).',
          body: registerSchema,
          response: {
            201: successEnvelopeSchema(authResponseSchema),
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const { user, created } = await deps.authService.registerUser(request.body);
        const needsVerification = user.phone !== null && user.phoneVerifiedAt === null;
        const roles = needsVerification ? [] : await deps.authService.getUserRoles(user.id);
        return reply.code(created ? 201 : 200).send(
          successEnvelope(
            needsVerification
              ? 'Registrasi berhasil. Kode OTP dikirim via WhatsApp.'
              : 'Registrasi berhasil.',
            {
              user: toPublicUser(user),
              token: needsVerification
                ? null
                : app.jwt.sign({ sub: user.id, email: user.email, roles }),
            },
          ),
        );
      },
    );

    routes.post(
      '/register/identifier',
      {
        schema: {
          tags: ['auth'],
          summary: 'Registrasi ringkas aplikasi (identifier + password)',
          description:
            'Username dibuat otomatis; pendaftar HP menerima OTP WhatsApp ' +
            '(token ditahan sampai terverifikasi). Pendaftaran email ' +
            'sementara ditolak 400 EMAIL_OTP_DISABLED — daftar memakai ' +
            'nomor HP. Dipakai di: RegisterScreen → OtpScreen.',
          body: leanRegisterSchema,
          response: {
            201: successEnvelopeSchema(authResponseSchema),
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const { user, created, otpChannel } = await deps.authService.registerWithIdentifier(
          request.body,
        );
        const isEmail = request.body.identifier.includes('@');
        const needsVerification =
          isEmail || (user.phone !== null && user.phoneVerifiedAt === null);
        const roles = needsVerification ? [] : await deps.authService.getUserRoles(user.id);
        return reply.code(created ? 201 : 200).send(
          successEnvelope(
            otpChannel === 'email'
              ? 'Registrasi berhasil. Kode OTP dikirim via email.'
              : needsVerification
                ? 'Registrasi berhasil. Kode OTP dikirim via WhatsApp.'
                : 'Registrasi berhasil.',
            {
              user: toPublicUser(user),
              token: needsVerification
                ? null
                : app.jwt.sign({ sub: user.id, email: user.email, roles }),
            },
          ),
        );
      },
    );

    routes.post(
      '/login',
      {
        schema: {
          tags: ['auth'],
          summary: 'Login dan dapatkan token JWT',
          description:
            'Masuk dengan email/HP + password; membalas user + token JWT. ' +
            '403 bila HP belum terverifikasi atau akun ditangguhkan. ' +
            'Dipakai di: LoginScreen.',
          body: loginSchema,
          response: {
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const user = await deps.authService.loginWithPassword(request.body);
        const roles = await deps.authService.getUserRoles(user.id);
        const token = app.jwt.sign({ sub: user.id, email: user.email, roles });
        return reply.send(
          successEnvelope('Login berhasil.', { user: toPublicUser(user), token }),
        );
      },
    );

    routes.get(
      '/me',
      {
        onRequest: [app.authenticate],
        schema: {
          tags: ['auth'],
          summary: 'Profil pengguna saat ini',
          description:
            'Data user login (tanpa token) untuk validasi sesi dan data dasar. ' +
            'Dipakai di: SplashScreen, ProfileScreen.',
          security: [{ bearerAuth: [] }],
          response: {
            200: successEnvelopeSchema(meResponseSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const user = await deps.authService.getUserById(request.user.sub);
        return successEnvelope('Profil berhasil dimuat.', { user: toPublicUser(user) });
      },
    );

    routes.get(
      '/session',
      {
        onRequest: [app.authenticate],
        schema: {
          tags: ['auth'],
          summary: 'Sesi routing aplikasi',
          description:
            'Status akun + pendaftaran + channel untuk menentukan rute /fl /ol /hy /status /channel. ' +
            'Dipakai di: SplashScreen + router aplikasi (homeRouteFor).',
          security: [{ bearerAuth: [] }],
          response: {
            200: successEnvelopeSchema(sessionResponseSchema),
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const session = await deps.sessionService.getSession(request.user.sub);
        return successEnvelope('Sesi berhasil dimuat.', session);
      },
    );

    routes.post(
      '/google',
      {
        schema: {
          tags: ['auth'],
          summary: 'Login dengan Google ID token',
          description:
            'Aplikasi menukar sesi Google menjadi ID token, lalu API memverifikasinya ' +
            'ke Google dan membalas user + JWT seperti login biasa. Dipakai di: ' +
            'LoginScreen (tombol Masuk dengan Google).',
          body: googleLoginSchema,
          response: {
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const profile = await deps.google.verifyIdToken(request.body.idToken);
        const user = await deps.authService.loginWithGoogle(profile);
        const roles = await deps.authService.getUserRoles(user.id);
        const token = app.jwt.sign({ sub: user.id, email: user.email, roles });
        return reply.send(
          successEnvelope('Login Google berhasil.', { user: toPublicUser(user), token }),
        );
      },
    );

    routes.post(
      '/verify-otp',
      {
        schema: {
          tags: ['auth'],
          summary: 'Verifikasi kode OTP WhatsApp',
          description:
            'Menandai nomor HP terverifikasi dan membalas user + JWT ' +
            'seperti login biasa; menerima phone ATAU identifier. Kanal ' +
            'email sementara nonaktif. Dipakai di: OtpScreen (registrasi).',
          body: verifyOtpSchema,
          response: {
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            410: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const user = await deps.authService.verifyPhoneOtp(
          request.body.phone ?? request.body.identifier ?? '',
          request.body.code,
        );
        const roles = await deps.authService.getUserRoles(user.id);
        const token = app.jwt.sign({ sub: user.id, email: user.email, roles });
        return reply.send(
          successEnvelope('Akun anda terverifikasi', { user: toPublicUser(user), token }),
        );
      },
    );

    routes.post(
      '/verify-email-otp',
      {
        schema: {
          tags: ['auth'],
          summary: 'Verifikasi kode OTP email',
          description:
            'SEMENTARA NONAKTIF: selalu 400 EMAIL_OTP_DISABLED. Bila kanal ' +
            'email dinyalakan lagi, menukar kode OTP email pendaftar ' +
            'email-only dengan user + JWT; HP tetap wajib dilengkapi ' +
            'sebelum KYC. Dipakai di: OtpScreen (mode email).',
          body: verifyEmailOtpSchema,
          response: {
            200: successEnvelopeSchema(authResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            410: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const user = await deps.authService.verifyEmailOtp(
          request.body.identifier,
          request.body.code,
        );
        const roles = await deps.authService.getUserRoles(user.id);
        const token = app.jwt.sign({ sub: user.id, email: user.email, roles });
        return reply.send(
          successEnvelope('Email anda terverifikasi', { user: toPublicUser(user), token }),
        );
      },
    );

    routes.post(
      '/resend-otp',
      {
        schema: {
          tags: ['auth'],
          summary: 'Kirim ulang kode OTP WhatsApp',
          description:
            'Menerbitkan kode baru; dibatasi cooldown 60 detik per pengiriman. ' +
            'Kanal email sementara nonaktif (hanya WhatsApp). Dipakai di: ' +
            'OtpScreen (tombol kirim ulang).',
          body: resendOtpSchema,
          response: {
            200: emptyDataEnvelopeSchema,
            400: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const { sent } = await deps.authService.resendPhoneOtp(
          request.body.phone ?? request.body.identifier ?? '',
        );
        return successEnvelope(
          sent ? 'Kode OTP berhasil dikirimkan.' : 'Tidak ada OTP yang perlu dikirim.',
          null,
        );
      },
    );

    routes.post(
      '/phone',
      {
        onRequest: [app.authenticate],
        schema: {
          tags: ['auth'],
          summary: 'Daftarkan nomor HP dan kirim OTP',
          description:
            'Untuk user login yang belum punya HP (pendaftar email/Google); ' +
            'verifikasi lewat endpoint verify-otp. Dipakai di: layar Lengkapi ' +
            'HP (baru saat wiring) sebelum KYC.',
          security: [{ bearerAuth: [] }],
          body: submitPhoneSchema,
          response: {
            200: emptyDataEnvelopeSchema,
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            409: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        await deps.authService.submitPhoneNumber(request.user.sub, request.body.phone);
        return successEnvelope('Kode OTP berhasil dikirimkan.', null);
      },
    );

    routes.post(
      '/forgot-password',
      {
        schema: {
          tags: ['auth'],
          summary: 'Minta kode OTP lupa password',
          description:
            'OTP dikirim via WhatsApp; identifier email sementara ditolak ' +
            '400 EMAIL_OTP_DISABLED. Dibatas cooldown 60 detik. Respons ' +
            'membawa kanal + tujuan tersamar untuk judul layar aplikasi. ' +
            'Dipakai di: ForgotPasswordScreen.',
          body: forgotPasswordSchema,
          response: {
            200: successEnvelopeSchema(forgotPasswordResponseSchema),
            400: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        const destination = await deps.authService.requestPasswordReset(request.body.identifier);
        const via = destination.channel === 'email' ? 'email' : 'WhatsApp';
        return successEnvelope(`Kode OTP dikirim via ${via}.`, destination);
      },
    );

    routes.post(
      '/verify-reset-otp',
      {
        schema: {
          tags: ['auth'],
          summary: 'Verifikasi OTP lupa password',
          description:
            'Menukar kode OTP yang benar dengan token reset 15 menit. ' +
            'Dipakai di: OtpScreen (mode reset password).',
          body: verifyResetOtpSchema,
          response: {
            200: successEnvelopeSchema(resetTokenResponseSchema),
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
            404: errorEnvelopeSchema,
            410: errorEnvelopeSchema,
            429: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const user = await deps.authService.verifyResetOtp(
          request.body.identifier,
          request.body.code,
        );
        const resetToken = app.jwt.sign({ sub: user.id, purpose: 'password_reset' }, { expiresIn: '15m' });
        return reply.send(successEnvelope('Kode OTP benar.', { resetToken }));
      },
    );

    routes.post(
      '/reset-password',
      {
        schema: {
          tags: ['auth'],
          summary: 'Setel password baru dengan token reset',
          description:
            'Menukar token reset 15 menit menjadi password baru (alias password ' +
            'diterima). Dipakai di: NewPasswordScreen → PasswordChangedScreen.',
          body: resetPasswordSchema,
          response: {
            200: emptyDataEnvelopeSchema,
            400: errorEnvelopeSchema,
            401: errorEnvelopeSchema,
          },
        },
      },
      async (request) => {
        let decoded: { sub?: unknown; purpose?: unknown };
        try {
          decoded = app.jwt.verify<{ sub?: unknown; purpose?: unknown }>(request.body.token);
        } catch {
          throw new UnauthorizedError('Token reset tidak valid atau kedaluwarsa');
        }
        if (typeof decoded.sub !== 'string' || decoded.purpose !== 'password_reset') {
          throw new UnauthorizedError('Token reset tidak valid atau kedaluwarsa');
        }
        await deps.authService.resetUserPassword(
          decoded.sub,
          request.body.newPassword ?? request.body.password ?? '',
        );
        return successEnvelope('Password berhasil diubah. Silakan login.', null);
      },
    );

    routes.post(
      '/refresh',
      {
        onRequest: [app.authenticate],
        schema: {
          tags: ['auth'],
          summary: 'Perbarui token JWT dari sesi valid',
          description:
            'Menerbitkan token baru dengan role terkini; menolak akun ditangguhkan. ' +
            'Dipakai di: apiClient (interceptor background) saat token kedaluwarsa.',
          security: [{ bearerAuth: [] }],
          response: {
            200: successEnvelopeSchema(authResponseSchema),
            401: errorEnvelopeSchema,
            403: errorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const user = await deps.authService.refreshSession(request.user.sub);
        const roles = await deps.authService.getUserRoles(user.id);
        const token = app.jwt.sign({ sub: user.id, email: user.email, roles });
        return reply.send(
          successEnvelope('Sesi berhasil diperbarui.', { user: toPublicUser(user), token }),
        );
      },
    );
  };
}
