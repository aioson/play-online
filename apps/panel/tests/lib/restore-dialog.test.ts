import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../lib/internal-api.js', () => ({ queryCall: vi.fn(), mutationCall: vi.fn() }));
vi.mock('../../lib/owner-bearer.js', () => ({ resolveOwnerBearer: vi.fn() }));
vi.mock('../../lib/reauth.js', () => ({ reauthenticate: vi.fn(), reauthMode: vi.fn() }));

import { RestoreDialog } from '../../components/features/workbench/RestoreDialog.js';
import { startAppRestore } from '../../lib/app-container-db-actions.js';
import { mutationCall, queryCall } from '../../lib/internal-api.js';
import { resolveOwnerBearer } from '../../lib/owner-bearer.js';
import { reauthenticate } from '../../lib/reauth.js';

const input = { typedName: 'shop', secret: '123456' };
const messages = JSON.parse(readFileSync(new URL('../../i18n/messages/pt-BR.json', import.meta.url), 'utf8'));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveOwnerBearer).mockResolvedValue({ ok: true, ownerUserId: 'owner-user', bearer: 'test-bearer' });
  vi.mocked(queryCall).mockResolvedValue({ ok: true, data: { isOwner: true } });
});

it('AC-vad-19 renders the four warnings and both confirmation fields', () => {
  const rendered = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'pt-BR', messages, timeZone: 'UTC',
    children: createElement(RestoreDialog, { databaseKey: 'app:shop', databaseName: 'shop', app: 'Shop',
      copy: { id: '1', createdAt: '2026-12-02T12:00:00Z', file: 'backup.dump', reason: 'manual', bytes: 12 },
      date: '02/12 12:00', mode: 'totp', formatCopyFailure: () => '', onClose: () => {}, onComplete: () => {},
    }) }));
  expect(rendered.match(/<li>/g)).toHaveLength(4);
  expect(rendered).toContain('Os dados atuais de Shop serão trocados pelos da cópia de 02/12 12:00.');
  expect(rendered).toContain('Antes, o Play faz uma cópia do que existe agora.');
  expect(rendered).toContain('O app e os workers ficam fora do ar');
  expect(rendered).toContain('Só cópias feitas pelo Play');
  expect(rendered).toContain('data-reauth-field="name"');
  expect(rendered).toMatch(/autocomplete="one-time-code"/i);
});

it('AC-vad-19 sends the copy and typed name to the core only after reauthentication', async () => {
  vi.mocked(reauthenticate).mockResolvedValue({ ok: true, mode: 'totp' });
  vi.mocked(mutationCall).mockResolvedValue({ ok: true, data: { ok: true, operationId: 'test-op' } });
  await expect(startAppRestore('app:shop', '1', input)).resolves.toEqual({ ok: true, operationId: 'test-op' });
  expect(reauthenticate).toHaveBeenCalledWith({ ownerUserId: 'owner-user', bearer: 'test-bearer', secret: '123456', sixDigitCode: true });
  expect(mutationCall).toHaveBeenCalledWith('appContainerDatabases.restore', { databaseKey: 'app:shop', id: '1', typedName: 'shop' });
});

it('AC-vad-19 AC-vad-33 only records a denial when reauthentication fails', async () => {
  vi.mocked(reauthenticate).mockResolvedValue({ ok: false, reason: 'invalid', mode: 'totp' });
  await expect(startAppRestore('app:shop', '1', input)).resolves.toEqual({ ok: false, reason: 'invalid' });
  expect(mutationCall).toHaveBeenCalledTimes(1);
  expect(mutationCall).toHaveBeenCalledWith('appContainerDatabases.recordRestoreDenied', { databaseKey: 'app:shop' });
});

it('AC-vad-20 refuses a coadministrator without sending their code', async () => {
  vi.mocked(queryCall).mockResolvedValue({ ok: true, data: { isOwner: false } });
  await expect(startAppRestore('app:shop', '1', input)).resolves.toEqual({ ok: false, reason: 'forbidden' });
  expect(reauthenticate).not.toHaveBeenCalled();
  expect(mutationCall).toHaveBeenCalledTimes(1);
  expect(mutationCall).toHaveBeenCalledWith('appContainerDatabases.recordRestoreDenied', { databaseKey: 'app:shop' });
});
