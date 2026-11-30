import type { FastifyPluginAsync } from 'fastify';
import * as QRCode from 'qrcode';
import type { WhatsappService } from './whatsapp.service.js';

/** Data dinamis halaman pairing WhatsApp. */
export interface PairingPageData {
  title: string;
  connected: boolean;
  connectedSince?: string;
  qrImage?: string | null;
  qrError?: string | null;
  refreshSeconds?: number | null;
}

/** Meloloskan teks agar aman disisipkan ke HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Merender halaman pairing WhatsApp (port setia dashboard edusales-notif):
 * status konek, QR siap pindai, atau spinner tunggu dengan refresh otomatis.
 */
export function renderPairingPage(data: PairingPageData): string {
  const refreshMeta =
    data.refreshSeconds && data.refreshSeconds > 0
      ? `<meta http-equiv="refresh" content="${data.refreshSeconds}" />`
      : '';
  const head = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(data.title)}</title>
    ${refreshMeta}
    <!-- Google Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />
    <!-- Tailwind CSS via CDN -->
    <script src="https://cdn.tailwindcss.com"></script>
    <!-- Font Awesome untuk ikon -->
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" />
    <style>
        * {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        }
        body::before {
            content: '';
            position: fixed;
            inset: 0;
            background:
                radial-gradient(circle at 20% 50%, rgba(102, 126, 234, 0.15) 0%, transparent 50%),
                radial-gradient(circle at 80% 80%, rgba(118, 75, 162, 0.15) 0%, transparent 50%),
                radial-gradient(circle at 40% 20%, rgba(99, 102, 241, 0.1) 0%, transparent 50%);
            animation: floatBg 30s ease-in-out infinite;
            z-index: 0;
        }
        @keyframes floatBg {
            0%, 100% { transform: translate(0, 0) scale(1); }
            33% { transform: translate(2%, -2%) scale(1.05); }
            66% { transform: translate(-1%, 3%) scale(0.95); }
        }
        .orb {
            position: fixed;
            border-radius: 50%;
            filter: blur(80px);
            opacity: 0.3;
            z-index: 0;
            animation: orbFloat 20s ease-in-out infinite;
        }
        .orb-1 {
            width: 400px;
            height: 400px;
            background: #667eea;
            top: -100px;
            right: -100px;
            animation-delay: 0s;
        }
        .orb-2 {
            width: 300px;
            height: 300px;
            background: #764ba2;
            bottom: -50px;
            left: -50px;
            animation-delay: -5s;
        }
        .orb-3 {
            width: 200px;
            height: 200px;
            background: #8b5cf6;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            animation-delay: -10s;
        }
        @keyframes orbFloat {
            0%, 100% { transform: translate(0, 0) scale(1); }
            33% { transform: translate(30px, -30px) scale(1.1); }
            66% { transform: translate(-20px, 20px) scale(0.9); }
        }
        .glass-container {
            background: rgba(255, 255, 255, 0.08);
            backdrop-filter: blur(30px);
            -webkit-backdrop-filter: blur(30px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow:
                0 40px 100px rgba(0, 0, 0, 0.4),
                inset 0 1px 0 rgba(255, 255, 255, 0.1);
            animation: slideUp 0.8s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes slideUp {
            from {
                opacity: 0;
                transform: translateY(60px) scale(0.96);
            }
            to {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
        }
        .icon-pulse {
            animation: pulse 2.5s ease-in-out infinite;
        }
        @keyframes pulse {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.05); }
        }
        @keyframes blink {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.3; transform: scale(0.8); }
        }
        .dot-blink {
            animation: blink 1.5s ease-in-out infinite;
        }
        .qr-glow {
            box-shadow:
                0 8px 40px rgba(99, 102, 241, 0.3),
                0 0 60px rgba(99, 102, 241, 0.1);
            transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .qr-glow:hover {
            transform: scale(1.03) rotate(-1deg);
            box-shadow:
                0 12px 60px rgba(99, 102, 241, 0.4),
                0 0 80px rgba(99, 102, 241, 0.15);
        }
        .custom-scroll::-webkit-scrollbar {
            width: 4px;
        }
        .custom-scroll::-webkit-scrollbar-track {
            background: transparent;
        }
        .custom-scroll::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.2);
            border-radius: 10px;
        }
        .text-gradient {
            background: linear-gradient(135deg, #a78bfa, #818cf8, #6366f1);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
        }
        .glass-card {
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.08);
            backdrop-filter: blur(10px);
            transition: all 0.3s ease;
        }
        .glass-card:hover {
            transform: translateY(-2px);
        }
        .glass-card-green {
            background: rgba(16, 185, 129, 0.1);
            border: 1px solid rgba(16, 185, 129, 0.15);
        }
        .glass-card-red {
            background: rgba(239, 68, 68, 0.1);
            border: 1px solid rgba(239, 68, 68, 0.15);
        }
        .btn-primary {
            background: linear-gradient(135deg, #6366f1, #8b5cf6);
            transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .btn-primary:hover {
            transform: translateY(-3px) scale(1.01);
            box-shadow: 0 8px 40px rgba(99, 102, 241, 0.4);
        }
        .btn-success {
            background: linear-gradient(135deg, #22c55e, #16a34a);
            transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .btn-success:hover {
            transform: translateY(-3px) scale(1.01);
            box-shadow: 0 8px 40px rgba(34, 197, 94, 0.4);
        }
        .spinner {
            width: 48px;
            height: 48px;
            border-radius: 50%;
            border: 4px solid rgba(255, 255, 255, 0.1);
            border-top-color: #818cf8;
            animation: spin 0.8s cubic-bezier(0.6, 0, 0.4, 1) infinite;
            box-shadow: 0 0 30px rgba(99, 102, 241, 0.2);
        }
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .instruction-list {
            list-style: none;
            padding: 0;
            counter-reset: item;
        }
        .instruction-list li {
            counter-increment: item;
            padding: 8px 0 8px 40px;
            position: relative;
            color: rgba(255, 255, 255, 0.8);
            transition: all 0.3s ease;
        }
        .instruction-list li:hover {
            color: white;
            transform: translateX(4px);
        }
        .instruction-list li::before {
            content: counter(item);
            position: absolute;
            left: 0;
            top: 8px;
            width: 28px;
            height: 28px;
            background: linear-gradient(135deg, #6366f1, #8b5cf6);
            color: white;
            border-radius: 50%;
            font-size: 13px;
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s ease;
            box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);
        }
        .instruction-list li:hover::before {
            transform: scale(1.1) rotate(-5deg);
            box-shadow: 0 8px 24px rgba(99, 102, 241, 0.5);
        }
        .instruction-list li strong {
            color: white;
            font-weight: 600;
        }
        @media (max-width: 480px) {
            .orb-1, .orb-2, .orb-3 {
                display: none;
            }
        }
    </style>
</head>
`;
  const refreshNote =
    data.refreshSeconds && data.refreshSeconds > 0
      ? `<p class="text-xs text-white/50 mt-2">
                            <i class="fas fa-sync-alt mr-1"></i> Halaman akan refresh otomatis dalam ${data.refreshSeconds} detik
                        </p>`
      : '';
  const connectedView = `
            <!-- ====== SUDAH KONEK ====== -->
            <div class="text-center">
                <div class="text-[80px] block mb-2 icon-pulse drop-shadow-lg">
                    <i class="fas fa-check-circle text-emerald-400"></i>
                </div>
                <h1 class="text-[34px] font-black text-white mb-2 tracking-tight">
                    <span class="text-gradient">WhatsApp</span> Terhubung
                </h1>
                <p class="text-white/70 text-base font-light mb-7 leading-relaxed">
                    Bot WhatsApp siap mengirim notifikasi
                </p>
                <span class="inline-flex items-center gap-2 px-[22px] py-2 rounded-full text-sm font-semibold mb-5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 backdrop-blur-[10px]">
                    <span class="w-2 h-2 rounded-full bg-emerald-400 dot-blink"></span>
                    Connected
                </span>
                <div class="glass-card glass-card-green rounded-2xl p-[18px] mb-4">
                    <p class="text-sm text-white/80 leading-relaxed">
                        <strong class="text-white"><i class="fas fa-clock mr-2"></i>Terhubung sejak:</strong><br />
                        <span class="font-medium">${escapeHtml(data.connectedSince ?? '-')}</span>
                    </p>
                </div>
                <div class="glass-card rounded-2xl p-[18px] mb-4 text-left">
                    <p class="font-semibold flex items-center gap-2 text-white mb-1">
                        <i class="fas fa-book text-indigo-400"></i> Dokumentasi API
                    </p>
                    <p class="text-sm text-white/80 leading-relaxed">
                        Buka dokumentasi untuk melihat semua endpoint API yang tersedia
                    </p>
                </div>
                <div class="flex flex-col gap-3 mt-5">
                    <a href="/docs" target="_blank" class="btn-success inline-flex items-center justify-center gap-2.5 px-6 py-[14px] rounded-[14px] font-semibold text-white w-full text-[15px] no-underline">
                        <i class="fas fa-book-open"></i> Buka Dokumentasi API
                    </a>
                </div>
            </div>`;
  const qrView = `
            <!-- ====== QR SIAP PINDAI ====== -->
            <div class="text-center">
                <div class="text-[80px] block mb-2 icon-pulse drop-shadow-lg">
                    <i class="fas fa-qrcode text-indigo-400"></i>
                </div>
                <h1 class="text-[34px] font-black text-white mb-2 tracking-tight">
                    Hubungkan <span class="text-gradient">WhatsApp</span>
                </h1>
                <p class="text-white/70 text-base font-light mb-7 leading-relaxed">
                    Scan QR Code untuk mengirimkan notifikasi WA
                </p>
                <div class="flex justify-center my-5">
                    <div class="qr-glow bg-white p-5 rounded-2xl">
                        <img src="${data.qrImage ?? ''}" alt="QR Code" class="w-[210px] h-[210px] rounded-lg" />
                    </div>
                </div>
                <span class="inline-flex items-center gap-2 px-[22px] py-2 rounded-full text-sm font-semibold mb-5 bg-amber-500/20 text-amber-300 border border-amber-500/20 backdrop-blur-[10px]">
                    <span class="w-2 h-2 rounded-full bg-amber-400 dot-blink"></span>
                    Menunggu Scan
                </span>
                <div class="glass-card rounded-2xl p-[18px] mb-4 text-left">
                    <p class="font-semibold flex items-center gap-2 text-white mb-2">
                        <i class="fas fa-list-ul text-indigo-400"></i> Cara Menghubungkan:
                    </p>
                    <ol class="instruction-list">
                        <li>Buka WhatsApp di perangkat mobile</li>
                        <li>Tap menu <strong>●●●</strong> (Android) atau <strong>Settings</strong> (iOS)</li>
                        <li>Pilih <strong>WhatsApp Web / Perangkat Tertaut</strong></li>
                        <li>Scan QR Code di atas</li>
                    </ol>
                </div>
                <button onclick="window.location.reload()" class="btn-primary inline-flex items-center justify-center gap-2.5 px-6 py-[14px] rounded-[14px] font-semibold text-white w-full text-[15px] no-underline border-none cursor-pointer">
                    <i class="fas fa-sync-alt"></i> Refresh QR Code
                </button>
                ${refreshNote}
            </div>`;
  const waitingView = `
            <!-- ====== QR BELUM TERSEDIA ====== -->
            <div class="text-center">
                <div class="text-[80px] block mb-2 icon-pulse drop-shadow-lg">
                    <i class="fas fa-qrcode text-indigo-400"></i>
                </div>
                <h1 class="text-[34px] font-black text-white mb-2 tracking-tight">
                    Hubungkan <span class="text-gradient">WhatsApp</span>
                </h1>
                <p class="text-white/70 text-base font-light mb-7 leading-relaxed">
                    Scan QR Code untuk mengirimkan notifikasi WA
                </p>
                <div class="glass-card glass-card-red rounded-2xl p-[18px] mb-4">
                    <p class="font-semibold flex items-center gap-2 text-white mb-1">
                        <i class="fas fa-exclamation-triangle text-red-400"></i> Tunggu Sebentar !
                    </p>
                    <p class="text-sm text-white/80 leading-relaxed">${escapeHtml(data.qrError ?? 'Menyiapkan QR Code...')}</p>
                </div>
                <div class="flex flex-col items-center gap-3 my-5">
                    <div class="spinner"></div>
                    <p class="text-sm text-white/50">Menunggu QR Code...</p>
                </div>
                ${refreshNote}
            </div>`;
  const content = data.connected ? connectedView : data.qrImage ? qrView : waitingView;
  return `${head}<body class="min-h-screen flex items-center justify-center p-4 bg-[#0f0c29] overflow-hidden relative">
    <div class="orb orb-1"></div>
    <div class="orb orb-2"></div>
    <div class="orb orb-3"></div>
    <div class="glass-container rounded-[40px] p-[50px] w-full max-w-[520px] relative z-10 max-h-[90vh] overflow-y-auto custom-scroll">
        ${content}
        <div class="mt-7 pt-5 border-t border-white/5 text-center">
            <p class="text-xs text-white/30 leading-relaxed tracking-[0.3px]">
                WhatsApp Notification.<br />
                Powered by <span class="text-indigo-400 font-bold">Fastify</span> +
                <span class="text-emerald-400 font-bold">Baileys</span>
            </p>
        </div>
    </div>
</body>
</html>`;
}

/** Dependensi rute pairing: cukup status koneksi + QR saat ini. */
export interface PairingRoutesDeps {
  whatsappService: Pick<WhatsappService, 'getConnectionStatus' | 'getQRCode'>;
}

/**
 * Mendaftarkan halaman pairing WhatsApp publik (tanpa kunci) di GET
 * /pairing: QR disisipkan server-side agar bisa dibuka langsung di
 * browser lalu dipindai; refresh otomatis mengikuti status.
 */
export function createPairingRoutes(deps: PairingRoutesDeps): FastifyPluginAsync {
  return async (app) => {
    app.get('/pairing', { schema: { hide: true } }, async (_request, reply) => {
      const connected = deps.whatsappService.getConnectionStatus();
      if (connected) {
        return reply.type('text/html; charset=utf-8').send(
          renderPairingPage({
            title: 'WhatsApp - Connected',
            connected: true,
            connectedSince: new Date().toLocaleString('id-ID'),
          }),
        );
      }
      const pageData = await buildQrPageData(deps);
      return reply.type('text/html; charset=utf-8').send(renderPairingPage(pageData));
    });
  };
}

/** Menyusun data halaman saat belum konek: QR, tunggu, atau pesan error. */
async function buildQrPageData(deps: PairingRoutesDeps): Promise<PairingPageData> {
  try {
    const qr = deps.whatsappService.getQRCode();
    if (!qr) {
      return {
        title: 'WhatsApp Bot - Connect',
        connected: false,
        qrError: 'QR Code belum tersedia. Tunggu sebentar...',
        refreshSeconds: 5,
      };
    }
    const qrImage = await QRCode.toDataURL(qr, {
      type: 'image/png',
      margin: 2,
      width: 300,
      errorCorrectionLevel: 'H',
    });
    return {
      title: 'WhatsApp Bot - Connect',
      connected: false,
      qrImage,
      refreshSeconds: 10,
    };
  } catch {
    return {
      title: 'WhatsApp Bot - Error',
      connected: false,
      qrError: 'Gagal membuat QR Code. Muat ulang halaman.',
      refreshSeconds: 5,
    };
  }
}
