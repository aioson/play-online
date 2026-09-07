import { describe, expect, it } from 'vitest';

import config from '../../next.config.js';

// SF-aioson-play-online-10 — regressão de reconhecimento. O Next emite
// `X-Powered-By: Next.js` por padrão; o painel e o portal respondiam com ele
// nas rotas públicas. O teste trava o desligamento na origem: quem reescrever
// o next.config sem `poweredByHeader: false` quebra aqui, e não numa sonda
// meses depois.
//
// O portal não tem harness de teste próprio neste repo (sem vitest.config), e
// por isso a mesma linha lá é coberta apenas pela re-sonda HTTP registrada no
// artefato de achados.

describe('next.config do painel', () => {
  it('não anuncia a stack em X-Powered-By', () => {
    expect(config.poweredByHeader).toBe(false);
  });
});
