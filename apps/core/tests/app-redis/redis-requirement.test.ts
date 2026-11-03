import { describe, expect, it } from 'vitest';

import { APP_REDIS_VARIABLES, detectRedisRequirement, isRedisVariable } from '../../src/app-redis/redis-requirement.js';

// bancos-gerenciados (CAP-bgr-redis-app, BR-bgr-08, F12) — a build declares
// Redis in its `.env.example`: REDIS_URL or PROJECT_*_REDIS_URL.

describe('detectRedisRequirement — BR-bgr-08', () => {
  it('AC-bgr-30: REDIS_URL or a PROJECT_*_REDIS_URL declares Redis', () => {
    expect(detectRedisRequirement('REDIS_URL=\nAPP_KEY=x\n')).toEqual({ needed: true, declared: ['REDIS_URL'] });
    expect(detectRedisRequirement('PROJECT_QUEUE_REDIS_URL=\nPROJECT_CACHE_REDIS_URL=\n')).toEqual({ needed: true, declared: ['PROJECT_QUEUE_REDIS_URL', 'PROJECT_CACHE_REDIS_URL'] });
  });

  it('anything else is no Redis: other URLs, a commented key, no file', () => {
    expect(detectRedisRequirement('DATABASE_URL=\nREDIS_HOST=localhost\nMY_REDIS_URL_TIMEOUT=3\n')).toEqual({ needed: false, declared: [] });
    expect(detectRedisRequirement('# REDIS_URL=redis://localhost\n')).toEqual({ needed: false, declared: [] });
    expect(detectRedisRequirement(null)).toEqual({ needed: false, declared: [] });
  });

  it('the four variables the Play writes are the Envs form never shows', () => {
    expect([...APP_REDIS_VARIABLES]).toEqual(['PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL', 'REDIS_URL', 'PROJECT_REDIS_KEY_PREFIX']);
    for (const key of APP_REDIS_VARIABLES) expect(isRedisVariable(key), key).toBe(true);
    expect(isRedisVariable('PROJECT_SESSION_REDIS_URL')).toBe(true);
    expect(isRedisVariable('DATABASE_URL')).toBe(false);
  });
});
