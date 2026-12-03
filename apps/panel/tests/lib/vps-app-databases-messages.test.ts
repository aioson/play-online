import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function messagesFor(locale: string) {
  return JSON.parse(readFileSync(new URL(`../../i18n/messages/${locale}.json`, import.meta.url), 'utf8'));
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
    const brazilian = messagesFor('pt-BR').workbench;
    const english = messagesFor('en').workbench;
    expect(leaves(brazilian.appDatabases)).toEqual(leaves(english.appDatabases));
    expect(leaves(brazilian.removedCopies)).toEqual(leaves(english.removedCopies));
    for (const messages of [brazilian, english]) {
      const restore = messages.appDatabases.restore;
      expect(Object.keys(restore.steps).sort()).toEqual(['copy', 'restore', 'start', 'stop']);
      for (const key of ['success', 'rolled_back', 'rollback_failed']) {
        expect(restore[key]).toContain('{selected}');
        expect(restore[key]).toContain('{before}');
      }
      for (const key of ['disk_low','memory_low','operation_busy','empty','stopped']) expect(messages.appDatabases.copies[key]).toBeTruthy();
      for (const key of ['tab', 'rotate', 'rotateHelp', 'legacyReason', 'reveal', 'adminWarning', 'once', 'copy', 'unmask']) {
        expect(messages.appDatabases.credential[key]).toBeTruthy();
      }
      expect(messages.tree.origin.app_container).toBeTruthy();
      expect(messages.seal.origin.app_container).toContain('{engine}');
      for (const reason of ['database_stopped', 'database_unreachable', 'access_failed']) expect(messages.unavailable[reason]).toBeTruthy();
    }
  });

  it('AC-vad-03 keeps the pt-BR and English Docker services messages in parity', () => {
    const pt = messagesFor('pt-BR').services.docker;
    const en = messagesFor('en').services.docker;
    expect(leaves(pt)).toEqual(leaves(en));
    for (const view of [pt, en]) {
      expect(view.memory).toContain('{used, number}');
      expect(view.swap).toContain('{used, number}');
      expect(view.auth.start).toBeTruthy();
      expect(view.auth.addAddress).toBeTruthy();
    }
  });
});
