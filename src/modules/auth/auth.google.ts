import type { OAuth2Client, TokenPayload } from 'google-auth-library';
import { UnauthorizedError } from '../../shared/errors.js';

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

// Kontrak verifikasi token Google. Implementasi asli memakai
// google-auth-library, tests memakai stub tanpa network.
export interface GoogleVerifier {
  verifyIdToken(idToken: string): Promise<GoogleProfile>;
}

/** Memverifikasi Google ID token ke server Google memakai google-auth-library. */
export class GoogleAuthService implements GoogleVerifier {
  constructor(
    private readonly client: OAuth2Client,
    private readonly audience: string,
  ) {}

  /**
   * Memverifikasi tanda tangan, kedaluwarsa, dan audience ID token.
   * Mengembalikan profil Google bila valid, UnauthorizedError bila tidak.
   */
  async verifyIdToken(idToken: string): Promise<GoogleProfile> {
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: this.audience });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedError('Token Google tidak valid atau kedaluwarsa');
    }
    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedError('Token Google tidak memuat identitas yang lengkap');
    }
    if (payload.email_verified === false) {
      throw new UnauthorizedError('Email Google belum terverifikasi');
    }
    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name?.trim() ? payload.name : payload.email.split('@')[0] ?? 'Pengguna Google',
      picture: payload.picture ?? null,
    };
  }
}
