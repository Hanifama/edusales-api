import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BadRequestError } from '../../shared/errors.js';
import { uploadFolderSchema, type UploadResultBody } from './uploads.schemas.js';

/** Ekstensi yang diizinkan per tipe gambar; ekstensi diambil dari mime asli. */
const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heic',
};

/** Ekstensi yang diizinkan per tipe video; ekstensi diambil dari mime asli. */
const VIDEO_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
};

/** Folder yang boleh menerima video bukti (selain itu gambar saja). */
const VIDEO_FOLDERS = new Set(['online', 'tickets']);

/** Batas ukuran file: foto 5 MB, video 50 MB. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

/** Masukan penyimpanan file yang sudah dibaca ke memori. */
export interface SaveUploadInput {
  buffer: Buffer;
  mimeType: string;
  folderText: string;
  /** Basis URL dari request, misal http://localhost:3000. */
  requestBase: string;
}

/**
 * Logika bisnis upload: validasi folder/tipe/ukuran lalu simpan ke
 * uploads/<folder>/<uuid>.<ext> dan kembalikan URL penuhnya.
 */
export class UploadService {
  constructor(
    private readonly uploadDir: string,
    private readonly publicBaseUrl?: string,
  ) {}

  /** Menyimpan satu file upload dan mengembalikan URL penuhnya. */
  async saveUploadedFile(input: SaveUploadInput): Promise<UploadResultBody> {
    const folder = uploadFolderSchema.safeParse(input.folderText.trim().toLowerCase());
    if (!folder.success) {
      throw new BadRequestError('Folder upload tidak dikenal');
    }
    const mimeType = input.mimeType.toLowerCase();
    const imageExt = IMAGE_MIME_TO_EXT[mimeType];
    const videoExt = VIDEO_MIME_TO_EXT[mimeType];
    let ext: string;
    if (imageExt) {
      if (input.buffer.length > MAX_IMAGE_BYTES) {
        throw new BadRequestError('Ukuran foto maksimal 5 MB');
      }
      ext = imageExt;
    } else if (videoExt) {
      if (!VIDEO_FOLDERS.has(folder.data)) {
        throw new BadRequestError('Video hanya didukung untuk folder online dan tickets');
      }
      if (input.buffer.length > MAX_VIDEO_BYTES) {
        throw new BadRequestError('Ukuran video maksimal 50 MB');
      }
      ext = videoExt;
    } else {
      throw new BadRequestError(
        'Tipe file tidak didukung. Gunakan gambar JPG/PNG/WebP/HEIC atau video MP4/MOV.',
      );
    }
    // Nama file selalu UUID acak; nama asli user tidak pernah dipakai
    // agar tidak bisa traversal path atau tabrakan nama.
    const filename = `${randomUUID()}${ext}`;
    const folderPath = join(this.uploadDir, folder.data);
    await mkdir(folderPath, { recursive: true });
    await writeFile(join(folderPath, filename), input.buffer);
    const base = (this.publicBaseUrl ?? input.requestBase).replace(/\/$/, '');
    return {
      url: `${base}/uploads/${folder.data}/${filename}`,
      folder: folder.data,
      filename,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
    };
  }
}
