import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import { RemovedCopiesList } from '../../components/features/workbench/RemovedCopiesList.js';
const messages = JSON.parse(readFileSync(join(import.meta.dirname, '../../i18n/messages/pt-BR.json'), 'utf8'));
const row = { slug: 'shop', label: 'Shop', id: 'shop-Ab1234', createdAt: '2026-01-01T00:00:00Z', bytes: 4, files: [{ name: 'database.sql', bytes: 4 }] };
function render(isOwner: boolean, entries = [row]) {
  return renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'pt-BR', messages, timeZone: 'UTC',
    children: createElement(RemovedCopiesList, { entries, isOwner }) }));
}
it('AC-vad-17 AC-vad-18 both roles can download each file, only the owner sees deletion', () => {
  for (const isOwner of [false, true]) {
    const html = render(isOwner);
    expect(html).toContain('Baixar database.sql');
    expect(html.includes('>Apagar</button>')).toBe(isOwner);
  }
  expect(render(true, [])).toContain('Nenhuma cópia de app removido');
});
