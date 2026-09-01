import { describe, expect, it } from 'vitest';

import { isDevLoginEnabled } from '../../app/dev-login/route.js';

// AC-refound-05 / PROM-12 — a rota /dev-login emite sessão de owner sem
// credencial nenhuma. Se ela responder num VPS, o rate-limit e o 2FA do login
// real não valem nada: basta alcançar a URL para virar dono do painel. O gate
// é fail-closed — só abre com opt-in explícito no ambiente.

describe('/dev-login production gate', () => {
  it('AC-refound-05: stays closed when nothing is configured', () => {
    expect(isDevLoginEnabled({} as NodeJS.ProcessEnv)).toBe(false);
  });

  it('AC-refound-05: stays closed for every value that is not the explicit opt-in', () => {
    for (const value of ['', '0', 'false', 'true', 'yes', 'PANEL_DEV_LOGIN', ' 1', '1 ']) {
      expect(
        isDevLoginEnabled({ PANEL_DEV_LOGIN: value } as unknown as NodeJS.ProcessEnv),
        `PANEL_DEV_LOGIN=${JSON.stringify(value)} must not open the route`,
      ).toBe(false);
    }
  });

  it('AC-refound-05: a development NODE_ENV alone never opens it', () => {
    expect(
      isDevLoginEnabled({ NODE_ENV: 'development' } as unknown as NodeJS.ProcessEnv),
    ).toBe(false);
  });

  it('opens only with the explicit opt-in, so local development keeps working', () => {
    expect(
      isDevLoginEnabled({ PANEL_DEV_LOGIN: '1' } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
  });
});
