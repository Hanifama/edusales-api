/** Error aplikasi terstandar yang dipetakan ke respons HTTP oleh error handler. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** Error 400 untuk request yang tidak valid. */
export class BadRequestError extends AppError {
  constructor(message = 'Permintaan tidak valid') {
    super(400, 'BAD_REQUEST', message);
  }
}

/** Error 401 untuk request tanpa autentikasi yang sah. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Tidak terautentikasi') {
    super(401, 'UNAUTHORIZED', message);
  }
}

/** Error 404 untuk data yang tidak ditemukan. */
export class NotFoundError extends AppError {
  constructor(message = 'Data tidak ditemukan') {
    super(404, 'NOT_FOUND', message);
  }
}

/** Error 400 untuk akun OAuth-only yang belum punya password. */
export class PasswordNotSetError extends AppError {
  constructor(message = 'Akun ini masuk dengan Google dan belum punya password') {
    super(400, 'PASSWORD_NOT_SET', message);
  }
}

/** Error 403 untuk login yang nomor HP-nya belum terverifikasi OTP. */
export class PhoneNotVerifiedError extends AppError {
  constructor(message = 'Nomor HP belum diverifikasi. Masukkan kode OTP yang dikirim via WhatsApp.') {
    super(403, 'PHONE_NOT_VERIFIED', message);
  }
}

/** Error 403 untuk user terautentikasi tanpa role yang diizinkan. */
export class ForbiddenError extends AppError {
  constructor(message = 'Akses ditolak untuk role Anda.') {
    super(403, 'FORBIDDEN', message);
  }
}

/** Error 403 untuk akun yang ditangguhkan HRD. */
export class AccountSuspendedError extends AppError {
  constructor(message = 'Akun Anda ditangguhkan. Hubungi HRD untuk informasi lebih lanjut.') {
    super(403, 'ACCOUNT_SUSPENDED', message);
  }
}

/** Error 403 untuk akun yang sudah dihapus via pengajuan terverifikasi HRD. */
export class AccountDeletedError extends AppError {
  constructor(message = 'Akun Anda sudah dihapus. Hubungi HRD bila ini keliru.') {
    super(403, 'ACCOUNT_DELETED', message);
  }
}

/** Error 413 untuk berkas/body yang melebihi batas ukuran. */
export class PayloadTooLargeError extends AppError {
  constructor(message = 'Ukuran berkas melebihi batas maksimal.') {
    super(413, 'PAYLOAD_TOO_LARGE', message);
  }
}

/** Error 503 untuk dependensi hilir yang gangguan (database, WhatsApp). */
export class ServiceUnavailableError extends AppError {
  constructor(code = 'SERVICE_UNAVAILABLE', message = 'Layanan sedang gangguan. Coba lagi nanti.') {
    super(503, code, message);
  }
}

/** Kode error pg untuk koneksi/database yang tidak bisa dipakai. */
const PG_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EPIPE',
  'ECONNRESET',
  '3D000', // database tidak ada
  '28P01', // autentikasi gagal
  '53300', // koneksi habis
  '57P01', // admin shutdown
  '57P03', // cannot connect now
]);

/**
 * Memetakan error infrastruktur/dependensi menjadi AppError yang jujur,
 * atau null bila error tidak dikenal (tetap 500 generik tanpa bocor detail).
 * Dipakai error handler global agar kegagalan spesifik tidak pernah
 * tampil sebagai "kesalahan server" yang menyesatkan.
 */
export function mapInfrastructureError(err: unknown): AppError | null {
  if (err instanceof AppError) {
    return err;
  }
  if (typeof err !== 'object' || err === null) {
    return null;
  }
  const record = err as { code?: unknown; statusCode?: unknown };

  // Error bawaan Fastify: format JSON rusak dan body melebihi batas.
  if (record.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || record.code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
    return new BadRequestError('Format JSON tidak valid.');
  }
  if (record.statusCode === 413) {
    return new PayloadTooLargeError();
  }

  // Error driver pg: duplikat, kepanjangan, atau database tak terjangkau.
  if (record.code === '23505') {
    return new ConflictError('Data sudah ada atau duplikat.');
  }
  if (record.code === '22001') {
    return new BadRequestError('Salah satu data melebihi batas panjang yang diizinkan.');
  }
  if (typeof record.code === 'string' && PG_CONNECTION_CODES.has(record.code)) {
    return new ServiceUnavailableError('DATABASE_GANGGUAN', 'Basis data tidak dapat dihubungi. Coba lagi nanti.');
  }
  return null;
}

/** Error 410 untuk kode OTP yang sudah kedaluwarsa. */
export class OtpExpiredError extends AppError {
  constructor(message = 'Kode OTP kedaluwarsa. Minta kode baru.') {
    super(410, 'OTP_EXPIRED', message);
  }
}

/** Error 400 untuk kanal OTP email yang sedang dimatikan operator. */
export class EmailOtpDisabledError extends AppError {
  constructor(message = 'Layanan OTP email sedang tidak tersedia. Gunakan nomor WhatsApp.') {
    super(400, 'EMAIL_OTP_DISABLED', message);
  }
}

/** Error 429 untuk terlalu banyak percobaan dalam waktu singkat. */
export class TooManyRequestsError extends AppError {
  constructor(message = 'Terlalu banyak percobaan. Coba lagi nanti.') {
    super(429, 'TOO_MANY_REQUESTS', message);
  }
}

/** Error 409 untuk konflik data seperti email duplikat. */
export class ConflictError extends AppError {
  constructor(message = 'Data sudah ada') {
    super(409, 'CONFLICT', message);
  }
}
