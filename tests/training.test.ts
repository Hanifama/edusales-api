import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { InMemoryAccountRepository } from '../src/modules/account/account.repository.js';
import type { InMemoryWhatsappNotifier } from '../src/modules/auth/auth.notif.js';
import type { InMemoryTrainingRepository } from '../src/modules/training/training.repository.js';
import {
  buildTrainingTestContext,
  makeAgreement,
  makeQuizQuestion,
  makeSalesProfile,
  makeTrainingModule,
  makeTrainingSection,
  registerVerifiedUser,
} from './helpers.js';

let app: FastifyInstance;
let trainingRepository: InMemoryTrainingRepository;
let accountRepository: InMemoryAccountRepository;
let notifier: InMemoryWhatsappNotifier;
let token = '';
let userId = '';

const headers = () => ({ authorization: `Bearer ${token}` });

beforeAll(async () => {
  const ctx = await buildTrainingTestContext();
  app = ctx.app;
  trainingRepository = ctx.trainingRepository;
  accountRepository = ctx.accountRepository;
  notifier = ctx.notifier;

  const user = await registerVerifiedUser(app, notifier, {
    name: 'Sales Training',
    email: 'training@example.com',
    username: 'sales_training',
    password: 'password123',
    phone: '0812-9930-0001',
  });
  token = user.token;
  userId = user.userId;
  accountRepository.seedSalesProfile(makeSalesProfile(userId, { name: 'Sales Training' }));

  trainingRepository.seedModule(
    makeTrainingModule({ id: 'tr-1', category: 'product', sortOrder: 1 }),
    {
      sections: [makeTrainingSection()],
      questions: [
        makeQuizQuestion({ id: 'q1', correctIndex: 1, sortOrder: 1 }),
        makeQuizQuestion({ id: 'q2', correctIndex: 0, sortOrder: 2 }),
      ],
    },
  );
  trainingRepository.seedModule(
    makeTrainingModule({ id: 'tr-2', title: 'Modul SOP', category: 'sop', sortOrder: 2 }),
    { sections: [], questions: [makeQuizQuestion({ id: 'q3', sortOrder: 1 })] },
  );
  trainingRepository.seedAgreement(makeAgreement());
});

afterAll(async () => {
  await app.close();
});

describe('GET /api/v1/training/modules', () => {
  it('menolak tanpa token', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/training/modules' });
    expect(res.statusCode).toBe(401);
  });

  it('mengembalikan modul beserta progres awal', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { module_id: string; questionCount: number; progress: { status: string; materialRead: boolean } }[];
    };
    expect(body.data.map((item) => item.module_id)).toEqual(['tr-1', 'tr-2']);
    expect(body.data[0]?.questionCount).toBe(2);
    expect(body.data[0]?.progress).toMatchObject({ status: 'not_started', materialRead: false });
  });

  it('menyaring kategori', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules?category=sop',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { module_id: string }[] };
    expect(body.data.map((item) => item.module_id)).toEqual(['tr-2']);
  });
});

describe('GET /api/v1/training/modules/:id', () => {
  it('mengembalikan materi dan soal tanpa kunci jawaban', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-1',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        sections: { heading: string }[];
        quiz: Record<string, unknown>[];
      };
    };
    expect(body.data.sections).toHaveLength(1);
    expect(body.data.quiz).toHaveLength(2);
    expect(body.data.quiz[0]).not.toHaveProperty('correctIndex');
    expect(body.data.quiz[0]).not.toHaveProperty('explanation');
  });

  it('404 untuk modul asing', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-asing',
      headers: headers(),
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('POST /api/v1/training/modules/:id/read', () => {
  it('menandai dibaca dan mengubah status', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-2/read',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { materialRead: boolean; status: string } };
    expect(body.data.materialRead).toBe(true);
    expect(body.data.status).toBe('in_progress');
  });

  it('404 untuk modul asing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-asing/read',
      headers: headers(),
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('POST /api/v1/training/modules/:id/quiz-attempts', () => {
  it('menilai jawaban dan menyimpan best/last', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-1/quiz-attempts',
      headers: headers(),
      payload: { answers: [1, 2] },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: {
        score: number;
        correctCount: number;
        totalCount: number;
        passed: boolean;
        results: { questionId: string; correct: boolean; correctIndex: number; explanation: string }[];
      };
    };
    expect(body.data.correctCount).toBe(1);
    expect(body.data.totalCount).toBe(2);
    expect(body.data.score).toBe(50);
    expect(body.data.passed).toBe(false);
    expect(body.data.results).toHaveLength(2);
    expect(body.data.results[0]).toMatchObject({ questionId: 'q1', correct: true, correctIndex: 1 });
    expect(body.data.results[1]).toMatchObject({ questionId: 'q2', correct: false, correctIndex: 0 });

    const detail = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-1',
      headers: headers(),
    });
    const detailBody = detail.json() as {
      data: { progress: { status: string; materialRead: boolean; bestAttempt: { score: number } } };
    };
    expect(detailBody.data.progress.status).toBe('in_progress');
    expect(detailBody.data.progress.bestAttempt.score).toBe(50);
  });

  it('lulus saat skor mencapai passing dan best terbaru menang seri', async () => {
    const pass = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-1/quiz-attempts',
      headers: headers(),
      payload: { answers: [1, 0] },
    });
    expect(pass.statusCode).toBe(201);
    const passBody = pass.json() as { data: { score: number; passed: boolean } };
    expect(passBody.data.score).toBe(100);
    expect(passBody.data.passed).toBe(true);

    const modules = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules',
      headers: headers(),
    });
    const modulesBody = modules.json() as {
      data: { module_id: string; progress: { status: string } }[];
    };
    const tr1 = modulesBody.data.find((item) => item.module_id === 'tr-1');
    expect(tr1?.progress.status).toBe('completed');
  });

  it('menolak jumlah jawaban dan pilihan yang salah', async () => {
    const short = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-1/quiz-attempts',
      headers: headers(),
      payload: { answers: [1] },
    });
    const outOfRange = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-1/quiz-attempts',
      headers: headers(),
      payload: { answers: [1, 9] },
    });

    expect(short.statusCode).toBe(400);
    expect(outOfRange.statusCode).toBe(400);
  });

  it('404 untuk modul asing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/modules/tr-asing/quiz-attempts',
      headers: headers(),
      payload: { answers: [0] },
    });

    expect(res.statusCode).toBe(404);
  });
});

describe('GET /api/v1/training/modules/:id/quiz-attempts', () => {
  it('mengembalikan riwayat terbaru dulu beserta pembahasan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-1/quiz-attempts',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: {
        score: number;
        passed: boolean;
        answers: number[];
        results: { questionId: string; correct: boolean; correctIndex: number; explanation: string }[];
      }[];
    };
    expect(body.data).toHaveLength(2);
    expect(body.data[0]?.score).toBe(100);
    expect(body.data[0]?.passed).toBe(true);
    expect(body.data[0]?.results).toHaveLength(2);
    expect(body.data[0]?.results[0]).toMatchObject({ questionId: 'q1', correct: true });
    expect(body.data[1]?.score).toBe(50);
  });

  it('404 untuk modul asing, daftar kosong untuk modul tanpa attempt', async () => {
    const missing = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-asing/quiz-attempts',
      headers: headers(),
    });
    const empty = await app.inject({
      method: 'GET',
      url: '/api/v1/training/modules/tr-2/quiz-attempts',
      headers: headers(),
    });

    expect(missing.statusCode).toBe(404);
    expect(empty.statusCode).toBe(200);
    const emptyBody = empty.json() as { data: unknown[] };
    expect(emptyBody.data).toEqual([]);
  });
});

describe('GET /api/v1/training/agreement', () => {
  it('mengembalikan perjanjian aktif tanpa penerimaan', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/training/agreement',
      headers: headers(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      data: { version: string; clauses: unknown[]; acceptance: unknown };
    };
    expect(body.data.version).toBe('v1.2');
    expect(body.data.clauses).toHaveLength(1);
    expect(body.data.acceptance).toBeNull();
  });
});

describe('POST /api/v1/training/agreement/accept', () => {
  it('menyetujui dan memberi kode bukti', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/agreement/accept',
      headers: headers(),
      payload: { version: 'v1.2' },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      data: { receiptCode: string; salesName: string; salesCode: string; created: boolean };
    };
    expect(body.data.created).toBe(true);
    expect(body.data.receiptCode).toMatch(/^AGR-\d{4}-\d{4}$/);
    expect(body.data.salesName).toBe('Sales Training');
    expect(body.data.salesCode).toBe('EDU-000123');

    const agreement = await app.inject({
      method: 'GET',
      url: '/api/v1/training/agreement',
      headers: headers(),
    });
    const agreementBody = agreement.json() as {
      data: { acceptance: { receiptCode: string } | null };
    };
    expect(agreementBody.data.acceptance?.receiptCode).toBe(body.data.receiptCode);
  });

  it('idempotent untuk versi yang sama', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/agreement/accept',
      headers: headers(),
      payload: { version: 'v1.2' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { data: { created: boolean } };
    expect(body.data.created).toBe(false);
  });

  it('404 untuk versi asing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/training/agreement/accept',
      headers: headers(),
      payload: { version: 'v9.9' },
    });

    expect(res.statusCode).toBe(404);
  });
});

