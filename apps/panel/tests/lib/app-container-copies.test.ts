import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import { AppDatabaseCopies } from '../../components/features/workbench/AppDatabaseCopies.js';
const messages = JSON.parse(readFileSync(join(import.meta.dirname, '../../i18n/messages/pt-BR.json'), 'utf8'));

it('AC-vad-14 AC-vad-16 shows the creation action, and explains why a stopped database can only download previous copies', () => {
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'pt-BR', messages, timeZone: 'UTC',
    children: createElement(AppDatabaseCopies, { databaseKey: 'app:shop', databaseName: 'shop', app: 'Shop', running: false }) }));
  expect(html).toContain('Fazer cópia agora');
  expect(html).toMatch(/<button[^>]*disabled/);
  expect(html).toContain('As anteriores continuam disponíveis para baixar.');
});
