import { z } from 'zod';

export const widgetMetricSchema = z.object({
  label: z.string(),
  value: z.union([z.string(), z.number()]),
  trend: z.enum(['up', 'down', 'neutral']).optional(),
});

export const widgetQuickActionSchema = z.object({
  label: z.string(),
  href: z.string(),
});

export const widgetDataSchema = z.object({
  slug: z.string(),
  title: z.string(),
  icon: z.string().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  mode: z.enum(['data', 'iframe']).default('data'),
  metrics: z.array(widgetMetricSchema).max(4).optional(),
  quickActions: z.array(widgetQuickActionSchema).max(3).optional(),
  iframeUrl: z.string().optional(),
  iframeHeight: z.number().min(100).max(800).optional(),
});

export type WidgetMetric = z.infer<typeof widgetMetricSchema>;
export type WidgetQuickAction = z.infer<typeof widgetQuickActionSchema>;
export type WidgetData = z.infer<typeof widgetDataSchema>;
