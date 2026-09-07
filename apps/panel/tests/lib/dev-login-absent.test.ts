import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// AC-plc-03 / RULE-plc-02 / SF-aioson-play-online-16 (panel-login-config) — a
// rota `/dev-login` emitia sessão de dono sem credencial nenhuma, e a defesa
// era `PANEL_DEV_LOGIN=1` conferido em runtime: o backdoor viajava dentro do
// build de produção e bastava uma variável para abri-lo. A defesa agora é a
// ausência — a rota não existe. Este teste trava isso na origem, no mesmo
// padrão de `next-config.test.ts` (SF-10): quem reintroduzir a rota, ou voltar
// a gatear um caminho de sessão por variável de ambiente, quebra aqui e não
// numa sonda meses depois.
//
// A porta de entrada do ambiente de simulação passa a ser o login real contra
// o `AIOSON_COM_URL` configurado (AC-plc-04, `docker/dev-vps/README.md`).

const APP_DIR = fileURLToPath(new URL('../../app', import.meta.url));
const SOURCE_DIRS = ['app', 'lib', 'components'].map((dir) =>
  fileURLToPath(new URL(`../../${dir}`, import.meta.url)),
);
const SOURCE_EXTENSIONS = ['.ts', '.tsx'];

/** Segmentos de rota do App Router, do diretório para baixo. */
function routeSegments(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** Arquivos de código do painel, para varrer por referência à variável. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension)),
    )
    .map((entry) => join(entry.parentPath, entry.name));
}

describe('AC-plc-03: /dev-login fora do build', () => {
  it('AC-plc-03: não existe segmento de rota dev-login no App Router', () => {
    expect(routeSegments(APP_DIR)).not.toContain('dev-login');
  });

  it('AC-plc-03: nenhum caminho de sessão volta a ser gateado por PANEL_DEV_LOGIN', () => {
    const offenders = SOURCE_DIRS.flatMap(sourceFiles)
      .filter((file) => readFileSync(file, 'utf8').includes('PANEL_DEV_LOGIN'))
      .map((file) => relative(fileURLToPath(new URL('../..', import.meta.url)), file));

    expect(offenders).toEqual([]);
  });
});
