import { defineConfig } from 'vitest/config';

// Batas worker + timeout hook disetel eksplisit: suite memakai bcrypt
// di banyak beforeAll, dan 30 file paralel di mesin kecil membuat hook
// 10 detik bawaan sering timeout (HookTimeoutError) walau kode benar.
export default defineConfig({
  test: {
    maxWorkers: 4,
    hookTimeout: 60000,
  },
});
