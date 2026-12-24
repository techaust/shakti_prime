import { IMPLEMENTED_IMPORT_KINDS, type ImplementedImportKind } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

// Every kind of file has its own words (visual audit P1, P25). The messages are found in the
// catalogue, not listed here: a kind added later, or a message that starts to name the kind, is
// walked without a change to this test, and fails until the kind has words.

interface Catalogue {
  [key: string]: string | Catalogue;
}

/** Every message under `imports` that chooses its words by the kind of file, by its key. */
function byKind(node: Catalogue, path = 'imports'): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) => {
    const at = `${path}.${key}`;
    if (typeof value !== 'string') return byKind(value, at);
    return value.includes('{kind, select,') ? [[at, value] as [string, string]] : [];
  });
}

const messages = byKind(en.imports);

/** What each message says for a kind; one no message has a case for falls to the words of `other`. */
function words(key: string, kind: string, count: number): string {
  const t = createTranslator({ locale: 'en', messages: en });
  return (t as unknown as (key: string, values: Record<string, unknown>) => string)(key, {
    kind,
    count,
    shown: String(count),
    row: '4',
    site: 'none',
    most: '20',
    file: 'the file',
  });
}

const OFFICES = /post office|PIN code|\boffices?\b/i;

describe('the words of each kind of import', () => {
  it('finds the matching, the check, the adding, the end and the undo', () => {
    expect(messages.map(([key]) => key).sort()).toEqual([
      'imports.check.commit',
      'imports.check.finding.sameAsRow',
      'imports.done.intro',
      'imports.done.rolledBackIntro',
      'imports.done.title',
      'imports.done.viewAdded',
      'imports.map.intro',
      'imports.rollbackDialog.done',
      'imports.rollbackDialog.intro',
    ]);
  });

  it.each(IMPLEMENTED_IMPORT_KINDS.map((kind) => [kind]))(
    'has words of its own for %s in every message',
    (kind: ImplementedImportKind) => {
      for (const [key] of messages) {
        for (const count of [1, 5]) {
          const said = words(key, kind, count);
          expect(said, key).not.toBe(words(key, 'a kind with no words', count));
          if (kind !== 'pin_codes') expect(said, key).not.toMatch(OFFICES);
        }
      }
    },
  );

  it('never speaks of offices to a kind that has no words yet', () => {
    for (const [key] of messages) {
      expect(words(key, 'a kind with no words', 5), key).not.toMatch(OFFICES);
    }
  });

  it('says that leads in use stay, in the question, the answer and the page', () => {
    for (const key of [
      'imports.rollbackDialog.intro',
      'imports.rollbackDialog.done',
      'imports.done.rolledBackIntro',
    ]) {
      expect(words(key, 'leads', 5), key).toContain('except any in use since');
    }
    expect(words('imports.rollbackDialog.intro', 'leads', 1)).toContain(
      'unless it is in use since',
    );
  });

  it('says that the same file puts undone items back on sale, never that nothing does', () => {
    for (const key of ['imports.rollbackDialog.intro', 'imports.done.rolledBackIntro']) {
      expect(words(key, 'items', 5), key).toContain(
        'Adding the same file again puts the items back',
      );
    }
    expect(words('imports.rollbackDialog.intro', 'items', 5)).not.toMatch(/can't reverse/);
  });

  it('names and explains every kind on the upload form', () => {
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      expect(en.imports.upload.kinds, kind).toHaveProperty(kind);
      expect(en.imports.upload.kindHelpers, kind).toHaveProperty(kind);
    }
  });

  it('says on the pages for every kind that a spreadsheet may hold more than leads or customers', () => {
    for (const text of [en.imports.intro, en.imports.empty, en.imports.upload.intro]) {
      expect(text).not.toMatch(/leads or customers/);
    }
  });

  it('points to the rows that may already be on the list by the name of their view', () => {
    expect(en.imports.check.suggestedHelper).toContain(`“${en.imports.check.views.suggested}”`);
  });
});
