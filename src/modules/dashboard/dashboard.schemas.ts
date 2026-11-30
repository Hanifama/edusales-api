import { z } from 'zod';

/** Channel dashboard: FL atau OL (HY memilih mode lewat param). */
export const dashboardChannelSchema = z.enum(['FL', 'OL']);

/** Query beranda: channel opsional (default ikut profil). */
export const homeQuerySchema = z.object({
  channel: dashboardChannelSchema.optional(),
});

/** Query ringkasan online: tanpa param (periode berjalan). */
export const onlineSummaryQuerySchema = z.object({});

/** Query target: channel + periode opsional. */
export const targetQuerySchema = z.object({
  channel: dashboardChannelSchema.optional(),
  period: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Periode harus YYYY-MM')
    .optional(),
});

/** Bentuk satu aktivitas terbaru beranda. */
export const recentActivitySchema = z.object({
  id: z.string(),
  kind: z.enum(['visit', 'sale']),
  title: z.string(),
  subtitle: z.string(),
  time: z.string(),
  status: z.enum(['approved', 'validated', 'review', 'needs_revision', 'rejected']),
});

/** Bentuk beranda sales lapangan. */
export const flHomeSchema = z.object({
  salesCode: z.string(),
  channelLabel: z.string(),
  hasUnreadNotifications: z.boolean(),
  visitsToday: z.number(),
  activeStores: z.number(),
  targetPercent: z.number(),
  estimatedCommission: z.number().optional(),
  recent: z.array(recentActivitySchema),
});

/** Bentuk tren naik/turun dibanding periode lalu. */
export const trendSchema = z
  .object({
    percent: z.number(),
    direction: z.enum(['up', 'down', 'flat']),
  })
  .nullable();

/** Bentuk ringkasan performa online. */
export const onlineSummaryDataSchema = z.object({
  total: z.number(),
  approved: z.number(),
  inReview: z.number(),
  rejected: z.number(),
  byType: z.object({
    posting: z.number(),
    live: z.number(),
    ads: z.number(),
    chat: z.number(),
    marketplace: z.number(),
  }),
  target: z.number(),
  targetPercent: z.number(),
  totalTrend: trendSchema,
  approvedTrend: trendSchema,
});

/** Bentuk satu aktivitas ringkas beranda online. */
export const onlineRecentSchema = z.object({
  activity_id: z.string(),
  type: z.string(),
  title: z.string(),
  platform: z.string(),
  at: z.string(),
  status: z.string(),
  reason: z.string().nullable(),
});

/** Bentuk beranda sales online. */
export const olHomeSchema = z.object({
  name: z.string(),
  salesCode: z.string(),
  channelLabel: z.string(),
  hasUnreadNotifications: z.boolean(),
  summary: onlineSummaryDataSchema,
  recent: z.array(onlineRecentSchema),
});

/** Bentuk respons beranda: channel + data sesuai channel. */
export const homeResponseSchema = z.union([
  z.object({ channel: z.literal('FL'), data: flHomeSchema }),
  z.object({ channel: z.literal('OL'), data: olHomeSchema }),
]);

/** Bentuk satu metrik KPI target. */
export const kpiMetricSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  achieved: z.number(),
  target: z.number(),
  unit: z.string(),
  isCurrency: z.boolean().optional(),
  sourceActionLabel: z.string().optional(),
});

/** Bentuk rincian per jenis promosi (OL). */
export const typeBreakdownSchema = z.object({
  type: z.string(),
  label: z.string(),
  achieved: z.number(),
  target: z.number(),
});

/** Bentuk target satu periode. */
export const targetPeriodSchema = z.object({
  periodName: z.string(),
  dateRange: z.string(),
  remainingDays: z.number(),
  overallPercent: z.number(),
  channel: z.string(),
  metrics: z.array(kpiMetricSchema),
  onlineTypeBreakdown: z.array(typeBreakdownSchema).optional(),
  notes: z.string().optional(),
});

export type RecentActivityBody = z.infer<typeof recentActivitySchema>;
export type HomeQuery = z.infer<typeof homeQuerySchema>;
export type OnlineSummaryQuery = z.infer<typeof onlineSummaryQuerySchema>;
export type TargetQuery = z.infer<typeof targetQuerySchema>;
export type HomeResponseBody = z.infer<typeof homeResponseSchema>;
export type OnlineSummaryDataBody = z.infer<typeof onlineSummaryDataSchema>;
export type TargetPeriodBody = z.infer<typeof targetPeriodSchema>;
