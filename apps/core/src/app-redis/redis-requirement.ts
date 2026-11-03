import { parseEnvExample, type EnvExampleResult } from '../install-wizard/env-example-parser.js';

// bancos-gerenciados (CAP-bgr-redis-app, BR-bgr-08, F12) — does the build need
// Redis? The answer comes from its `.env.example`, like the database's: a
// `REDIS_URL` or a `PROJECT_*_REDIS_URL` declared there. The manifest has no
// Redis field (the contract shared with aioson.com stays as it is). The Play
// then writes the four variables the desktop uses — the app's form never asks
// for them.

/** The four variables an app with Redis receives (RULE-bgr-13, IF-bgr-11). */
export const APP_REDIS_VARIABLES = ['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX'] as const;

const REDIS_URL_KEY = /^(REDIS_URL|PROJECT_[A-Z0-9_]*REDIS_URL)$/;

export interface RedisRequirement {
  needed: boolean;
  /** The Redis keys the `.env.example` declares. */
  declared: string[];
}

/** A key the Play writes for an app with Redis — the Envs form never shows it. */
export function isRedisVariable(key: string): boolean {
  return REDIS_URL_KEY.test(key) || key === 'PROJECT_REDIS_KEY_PREFIX';
}

export function detectRedisRequirement(envExample: string | EnvExampleResult | null | undefined): RedisRequirement {
  if (!envExample) return { needed: false, declared: [] };
  const parsed = typeof envExample === 'string' ? parseEnvExample(envExample) : envExample;
  const declared = parsed.fields.map((field) => field.key).filter((key) => REDIS_URL_KEY.test(key));
  return { needed: declared.length > 0, declared };
}
