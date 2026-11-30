import type { EmailNotifier } from '../email/email.service.js';

/** Kontrak pengirim OTP WhatsApp. */
export interface WhatsappNotifier {
  /** Mengirim kode OTP ke nomor HP tujuan. */
  sendOtp(toPhone: string, code: string): Promise<void>;
}

/** Pesan WA yang tercatat outbox in-memory. */
export interface SentWhatsappMessage {
  toPhone: string;
  code: string;
}

/** Pengirim OTP pura-pura untuk tests; pesannya bisa dibaca dari outbox. */
export class InMemoryWhatsappNotifier implements WhatsappNotifier {
  readonly outbox: SentWhatsappMessage[] = [];

  /** Mencatat OTP ke outbox tanpa mengirim ke mana pun. */
  async sendOtp(toPhone: string, code: string): Promise<void> {
    this.outbox.push({ toPhone, code });
  }
}

/** Email OTP yang tercatat outbox in-memory. */
export interface SentEmailMessage {
  toEmail: string;
  code: string;
}

/** Pengirim OTP email pura-pura untuk tests; bisa dibaca dari outbox. */
export class InMemoryEmailNotifier implements EmailNotifier {
  readonly outbox: SentEmailMessage[] = [];

  /** Mencatat OTP email ke outbox tanpa mengirim ke mana pun. */
  async sendOtpEmail(toEmail: string, code: string): Promise<void> {
    this.outbox.push({ toEmail, code });
  }
}
