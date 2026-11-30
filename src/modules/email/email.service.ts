import * as nodemailer from 'nodemailer';
import { ServiceUnavailableError } from '../../shared/errors.js';

/** Kontrak pengirim OTP email. */
export interface EmailNotifier {
  /** Mengirim kode OTP ke alamat email tujuan. */
  sendOtpEmail(toEmail: string, code: string): Promise<void>;
}

/** Konfigurasi SMTP dari environment. */
export interface EmailConfig {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
}

/** Hasil kirim email: id pesan SMTP atau penanda dev-log. */
export interface SendEmailResult {
  messageId: string | null;
  devLogged: boolean;
}

/** Logger minimal agar service bisa diuji tanpa console sungguhan. */
export interface EmailLogger {
  log(message: string): void;
  warn(message: string): void;
  debug(message: string): void;
}

/** Menyusun subjek email OTP. */
export function composeOtpSubject(): string {
  return 'Kode OTP EduSales Anda';
}

/** Menyusun isi teks email OTP. */
export function composeOtpText(code: string): string {
  return `Kode OTP EduSales Anda: ${code}\nBerlaku 10 menit. Jangan berikan kode ini ke siapa pun.`;
}

/**
 * Pengirim email generik via SMTP (nodemailer); dipakai auth untuk OTP
 * email hari ini dan notifikasi lain ke depannya.
 */
export class EmailService implements EmailNotifier {
  private transporter: nodemailer.Transporter | null = null;

  constructor(
    private readonly config: EmailConfig,
    private readonly logger: EmailLogger = console,
  ) {}

  /**
   * Mengirim kode OTP ke email; kegagalan SMTP menjadi 503 agar klien
   * tahu ini gangguan hilir, bukan salah input.
   */
  async sendOtpEmail(toEmail: string, code: string): Promise<void> {
    await this.sendEmail(toEmail, composeOtpSubject(), composeOtpText(code));
  }

  /**
   * Mengirim satu email; bila SMTP belum dikonfigurasi, email hanya
   * dicatat ke log (mode dev) agar alur lokal tetap bisa dicoba.
   */
  async sendEmail(
    to: string,
    subject: string,
    text?: string,
    html?: string,
  ): Promise<SendEmailResult> {
    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.warn(`[dev] SMTP belum dikonfigurasi. Email ke ${to} hanya dicatat log.`);
      this.logger.debug(`Subjek: ${subject}\n${text ?? '(html saja)'}`);
      return { messageId: null, devLogged: true };
    }
    const from = this.config.from ?? 'no-reply@edusales.id';
    let sent: unknown;
    try {
      sent = await transporter.sendMail({ from, to, subject, text, html });
    } catch {
      throw new ServiceUnavailableError(
        'EMAIL_GANGGUAN',
        'Layanan email sedang gangguan. Coba lagi nanti.',
      );
    }
    const messageId = extractMessageId(sent);
    this.logger.log(`Email terkirim ke ${to} (id: ${messageId ?? '-'}).`);
    return { messageId, devLogged: false };
  }

  /**
   * Membuat transporter SMTP sekali secara malas (lazy); null bila
   * host kosong sebagai penanda mode dev-log.
   */
  private getTransporter(): nodemailer.Transporter | null {
    if (this.transporter) {
      return this.transporter;
    }
    if (!this.config.host) {
      return null;
    }
    this.transporter = nodemailer.createTransport({
      host: this.config.host,
      port: this.config.port ?? 587,
      secure: this.config.secure ?? false,
      ...(this.config.user ? { auth: { user: this.config.user, pass: this.config.pass } } : {}),
    });
    return this.transporter;
  }
}

/** Mengambil message id dari hasil kirim SMTP yang tak bertipe. */
function extractMessageId(sent: unknown): string | null {
  if (typeof sent !== 'object' || sent === null || !('messageId' in sent)) {
    return null;
  }
  const id: unknown = sent.messageId;
  return typeof id === 'string' ? id : null;
}
