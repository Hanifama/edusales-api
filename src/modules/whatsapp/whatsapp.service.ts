import type { GroupMetadata, WASocket } from '@whiskeysockets/baileys';
import type { Boom as BoomType } from '@hapi/boom';
import * as fs from 'node:fs';
import { ServiceUnavailableError, NotFoundError } from '../../shared/errors.js';
import type { WhatsappNotifier } from '../auth/auth.notif.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Klien WhatsApp seproses untuk start/stop dari server. */
    whatsapp: WhatsappService;
  }
}

/** Berkas lampiran untuk pesan WhatsApp (buffer + mimetype + nama). */
export interface WhatsappFile {
  mimetype: string;
  originalname: string;
  buffer: Buffer;
}

/** Hasil broadcast ke banyak target beserta hitungannya. */
export interface WhatsappBroadcastResult {
  total: number;
  successCount: number;
  failedCount: number;
  results: { target: string; status: string; result?: unknown; error?: string }[];
}

/** Konfigurasi klien WhatsApp. */
export interface WhatsappConfig {
  /** Direktori sesi Baileys (auth_info); dibuat otomatis bila belum ada. */
  authDir: string;
}

/** Logger minimal agar service bisa diuji tanpa console sungguhan. */
export interface WhatsappLogger {
  log(message: string): void;
  warn(message: string, ...args: unknown[]): void;
  error(message: string, ...args: unknown[]): void;
  debug(message: string, ...args: unknown[]): void;
}

/** Mengubah HP Indonesia ke format WhatsApp (62..., tanpa +/spasi/strip). */
export function toWaPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

/** Menyusun isi pesan OTP WhatsApp. */
export function composeOtpMessage(code: string): string {
  return `Kode OTP EduSales Anda: ${code}\nBerlaku 10 menit. Jangan berikan kode ini ke siapa pun.`;
}

/**
 * Klien WhatsApp Baileys: koneksi, QR pairing, kirim pesan/media,
 * broadcast, dan grup. Hidup di dalam proses API; start/stop eksplisit
 * dari server agar tests tidak pernah membuka koneksi sungguhan.
 */
export class WhatsappService implements WhatsappNotifier {
  private sock: WASocket | null = null;
  private qrCode: string | null = null;
  private isConnected = false;
  private readonly groupCache = new Map<string, string>();
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 5;
  private isConnecting = false;
  private started = false;

  constructor(
    private readonly config: WhatsappConfig,
    private readonly logger: WhatsappLogger = console,
  ) {}

  /**
   * Memulai koneksi WhatsApp sekali; aman dipanggil ulang dan tidak
   * pernah melempar agar boot server tidak gagal saat WA gangguan.
   */
  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;
    try {
      await this.connectToWhatsApp();
    } catch (err) {
      this.logger.error('Koneksi awal WhatsApp gagal, dijadwalkan ulang.', err);
    }
  }

  /** Menutup koneksi WhatsApp dengan rapi (shutdown server/tests). */
  async stop(): Promise<void> {
    this.started = false;
    if (this.sock) {
      try {
        await this.sock.end(undefined);
      } catch (err) {
        this.logger.debug('Galat tutup soket (diabaikan).', err);
      }
      this.sock = null;
    }
    this.isConnected = false;
  }

  /**
   * Membuka koneksi ke WhatsApp dengan sesi multi-berkas; reconnect
   * otomatis saat putus kecuali logout eksplisit.
   */
  async connectToWhatsApp(): Promise<void> {
    if (this.isConnecting) {
      this.logger.log('Upaya koneksi sudah berjalan, dilewati.');
      return;
    }
    this.isConnecting = true;
    try {
      // Impor malas: Baileys berat, hanya dimuat saat koneksi dibuka agar
      // boot API dan tests tidak menanggungnya.
      const baileys = await import('@whiskeysockets/baileys');
      const qrTerm = await import('qrcode-terminal');
      this.qrCode = null;
      const { state, saveCreds } = await baileys.useMultiFileAuthState(this.config.authDir);
      this.sock = baileys.default({
        auth: state,
        printQRInTerminal: false,
        version: [2, 3000, 1043857760],
        browser: ['Edusales API', 'Chrome', '14.4.1'],
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 10000,
      });

      this.sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
          this.qrCode = qr;
          this.logger.log('QR WhatsApp terbit. Pindai untuk pairing.');
          qrTerm.generate(qr, { small: true });
          this.reconnectAttempts = 0;
        }
        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as BoomType)?.output?.statusCode;
          this.isConnected = false;
          this.qrCode = null;
          this.isConnecting = false;
          if (statusCode === baileys.DisconnectReason.loggedOut) {
            this.logger.error('Logout dari WhatsApp. Membersihkan sesi dan QR baru.');
            this.clearAuthFolder();
            setTimeout(() => {
              this.reconnectAttempts = 0;
              void this.connectToWhatsApp();
            }, 3000);
          } else {
            this.scheduleReconnect();
          }
        } else if (connection === 'open') {
          this.isConnected = true;
          this.isConnecting = false;
          this.reconnectAttempts = 0;
          this.logger.log('Koneksi WhatsApp tersambung.');
        }
      });

      this.sock.ev.on('creds.update', saveCreds);
      this.sock.ev.on('messages.upsert', ({ messages }) => {
        const msg = messages[0];
        if (msg && !msg.key.fromMe) {
          this.logger.log(`Pesan masuk dari: ${msg.key.remoteJid}`);
        }
      });
    } catch (error) {
      this.logger.error('Gagal membuka koneksi WhatsApp.', error);
      this.isConnecting = false;
      setTimeout(() => {
        this.logger.log('Mencoba ulang koneksi WhatsApp.');
        void this.connectToWhatsApp();
      }, 5000);
      throw error;
    }
  }

  /** Menjadwalkan reconnect dengan backoff eksponensial (maks 5x). */
  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.logger.error('Batas reconnect tercapai. Restart aplikasi secara manual.');
      return;
    }
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectAttempts += 1;
    this.logger.log(
      `Reconnect ${delay}ms lagi (percobaan ${this.reconnectAttempts}/${this.maxReconnectAttempts}).`,
    );
    setTimeout(() => {
      void this.connectToWhatsApp();
    }, delay);
  }

  /** Menghapus folder sesi agar QR pairing baru diterbitkan. */
  private clearAuthFolder(): void {
    try {
      if (fs.existsSync(this.config.authDir)) {
        fs.rmSync(this.config.authDir, { recursive: true, force: true });
        this.logger.log('Folder sesi WhatsApp dibersihkan.');
      }
    } catch (error) {
      this.logger.warn('Gagal membersihkan folder sesi WhatsApp.', error);
    }
  }

  /**
   * Memaksa reconnect: memutus soket, membersihkan sesi, dan konek
   * ulang untuk menerbitkan QR pairing baru.
   */
  async forceReconnect(): Promise<void> {
    this.logger.log('Memaksa reconnect WhatsApp.');
    this.isConnected = false;
    this.qrCode = null;
    this.reconnectAttempts = 0;
    this.isConnecting = false;
    this.clearAuthFolder();
    if (this.sock) {
      try {
        await this.sock.end(undefined);
      } catch (error) {
        this.logger.debug('Galat tutup soket (diabaikan).', error);
      }
      this.sock = null;
    }
    await this.connectToWhatsApp();
  }

  /** Mengambil QR pairing saat ini (null bila belum ada). */
  getQRCode(): string | null {
    return this.qrCode;
  }

  /** Mengecek status koneksi WhatsApp saat ini. */
  getConnectionStatus(): boolean {
    return this.isConnected;
  }

  /** Mengambil semua grup yang diikuti (404 bila WA putus). */
  async getAllGroups(): Promise<GroupMetadata[]> {
    const sock = this.requireSocket();
    const groups = await sock.groupFetchAllParticipating();
    const groupList = Object.values(groups);
    for (const group of groupList) {
      this.groupCache.set(group.subject.toLowerCase(), group.id);
    }
    return groupList;
  }

  /** Mencari id grup dari nama tampilannya (case-insensitive, pakai cache). */
  async findGroupByName(groupName: string): Promise<string | null> {
    const cachedId = this.groupCache.get(groupName.toLowerCase());
    if (cachedId) {
      return cachedId;
    }
    const groups = await this.getAllGroups();
    const found = groups.find(
      (group) => group.subject.toLowerCase() === groupName.toLowerCase(),
    );
    if (found) {
      this.groupCache.set(groupName.toLowerCase(), found.id);
      return found.id;
    }
    return null;
  }

  /** Merapikan pesan: escape newline, spasi ganda, dan trim. */
  private formatMessage(message: string): string {
    if (!message) return '';
    let formatted = message.replace(/\\n/g, '\n');
    formatted = formatted.replace(/\\t/g, '\t');
    formatted = formatted.replace(/\\r/g, '\r');
    formatted = formatted.replace(/,\s{2,}/g, ',\n\n');
    formatted = formatted.replace(/\.\s{2,}/g, '.\n\n');
    return formatted.trim();
  }

  /**
   * Mengirim pesan ke kontak personal atau grup; teks dikirim dulu bila
   * ada lampiran agar urutannya benar.
   */
  async sendMessage(
    to: string,
    message: string,
    file?: WhatsappFile,
    isGroup = false,
  ): Promise<unknown> {
    const sock = this.requireSocket();
    let jid: string;
    if (isGroup) {
      const groupId = await this.findGroupByName(to);
      if (!groupId) {
        throw new NotFoundError(`Grup "${to}" tidak ditemukan`);
      }
      jid = groupId;
    } else {
      jid = to.includes('@') ? to : `${to}@s.whatsapp.net`;
    }
    const formattedMessage = this.formatMessage(message);
    if (!file) {
      return sock.sendMessage(jid, { text: formattedMessage });
    }
    if (formattedMessage) {
      await sock.sendMessage(jid, { text: formattedMessage });
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const mimeType = file.mimetype;
    if (mimeType.startsWith('image/')) {
      return sock.sendMessage(jid, { image: file.buffer, caption: '' });
    }
    if (mimeType.startsWith('video/')) {
      return sock.sendMessage(jid, { video: file.buffer, caption: '' });
    }
    if (mimeType.startsWith('audio/')) {
      return sock.sendMessage(jid, { audio: file.buffer, mimetype: mimeType });
    }
    return sock.sendMessage(jid, {
      document: file.buffer,
      mimetype: mimeType,
      fileName: file.originalname,
      caption: '',
    });
  }

  /**
   * Broadcast pesan ke banyak target dengan jeda antar kirim; target
   * yang gagal dicatat tanpa menghentikan sisanya.
   */
  async broadcast(
    targets: string[],
    message: string,
    file?: WhatsappFile,
    isGroup = false,
    delay = 1000,
  ): Promise<WhatsappBroadcastResult> {
    this.requireSocket();
    const results: WhatsappBroadcastResult['results'] = [];
    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i] as string;
      try {
        const result = await this.sendMessage(target, message, file, isGroup);
        results.push({ target, status: 'success', result });
      } catch (error) {
        results.push({
          target,
          status: 'failed',
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
      if (i < targets.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    const successCount = results.filter((r) => r.status === 'success').length;
    return { total: results.length, successCount, failedCount: results.length - successCount, results };
  }

  /** Mengirim kode OTP ke nomor HP via WhatsApp (kontrak WhatsappNotifier). */
  async sendOtp(toPhone: string, code: string): Promise<void> {
    await this.sendMessage(toWaPhone(toPhone), composeOtpMessage(code));
  }

  /** Mengambil soket aktif atau menolak 503 bila WA belum terhubung. */
  private requireSocket(): WASocket {
    if (!this.isConnected || !this.sock) {
      throw new ServiceUnavailableError(
        'WA_NOT_CONNECTED',
        'WhatsApp belum terhubung. Pindai QR dulu.',
      );
    }
    return this.sock;
  }
}
