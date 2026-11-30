import { z } from 'zod';

/** Bentuk satu wilayah: value kanonis + label tampil, cerminan SelectOption aplikasi. */
export const regionSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export type RegionBody = z.infer<typeof regionSchema>;
