import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const contract = readFileSync(new URL('../../../../.aioson/docs/integrations/play-online-vps-contract.md', import.meta.url));
const document = contract.toString('utf8');
function section(n: number) { return document.split(new RegExp('^## ' + n + '\\. ', 'm'))[1]?.split(/^## /m)[0] ?? ''; }

it('AC-vad-30 AC-vad-31 keeps schema 1, all tunnel routes, the five refusals and the section 7 exception', () => {
  for (const path of ['POST /databases/{key}/access','GET /databases/{key}/backups','POST /databases/{key}/backups','GET /backups/{id}/file','GET /removed-backups','GET /removed-backups/{id}/files/{name}']) expect(section(4)).toContain(path);
  for (const code of ['database_not_found','database_stopped','database_unreachable','credential_rotated','backup_not_found']) expect(section(6)).toContain(code);
  expect(section(4)).toContain('não limita acessos simultâneos');
  expect(section(7)).toContain('POST /databases/{key}/access');
  expect(section(7)).toContain('Cache-Control: no-store');
  expect(section(7)).toContain('apenas em memória');
  expect(section(8)).toContain('Mudanças de 01/12');
});

const desktopCheckout = new URL('../../../../../aioson-play/', import.meta.url);
const desktopContract = process.env.PLAY_DESKTOP_CONTRACT || new URL('.aioson/docs/integrations/play-online-vps-contract.md', desktopCheckout);

// Standalone CI checkouts can supply the Desktop contract through PLAY_DESKTOP_CONTRACT.
it.skipIf(!process.env.PLAY_DESKTOP_CONTRACT && !existsSync(desktopCheckout))('AC-vad-30 has the same SHA-256 in both checkouts', () => {
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  expect(hash(contract)).toBe(hash(readFileSync(desktopContract)));
});
