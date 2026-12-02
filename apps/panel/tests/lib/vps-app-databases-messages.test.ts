import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function workbench(locale: string) {
  return JSON.parse(readFileSync(new URL(`../../i18n/messages/${locale}.json`, import.meta.url), 'utf8')).workbench;
}

function leaves(tree: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') return value.trim() ? [path] : [];
    return leaves(value as Record<string, unknown>, path);
  }).sort();
}

describe('app database messages', () => {
  it('AC-vad-03: keeps the pt-BR and English app database keys in parity', () => {
    const brazilian = workbench('pt-BR');
    const english = workbench('en');
    expect(leaves(brazilian.appDatabases)).toEqual(leaves(english.appDatabases));
    expect(leaves(brazilian.removedCopies)).toEqual(leaves(english.removedCopies));
    for (const messages of [brazilian, english]) {
      for (const key of ['disk_low','memory_low','operation_busy','empty','stopped']) expect(messages.appDatabases.copies[key]).toBeTruthy();
      for (const key of ['tab', 'rotate', 'rotateHelp', 'legacyReason', 'reveal', 'adminWarning', 'once', 'copy', 'unmask']) {
        expect(messages.appDatabases.credential[key]).toBeTruthy();
      }
      expect(messages.tree.origin.app_container).toBeTruthy();
      expect(messages.seal.origin.app_container).toContain('{engine}');
      for (const reason of ['database_stopped', 'database_unreachable', 'access_failed']) expect(messages.unavailable[reason]).toBeTruthy();
    }
  });
});
