import { describe, expect, it } from 'vitest';
import { foundPiece, markFound } from './found-words';
import {
  fileHref,
  filesHref,
  filesLook,
  filesOf,
  idParam,
  nameOfFile,
  partParam,
} from './knowledge';

const ID = '01990000-0000-7000-8000-00000000f001';

describe('the addresses of Files', () => {
  it('opens a file at a place, with the words that led there', () => {
    expect(fileHref(ID)).toBe(`/knowledge/files/${ID}`);
    expect(fileHref(ID, 3)).toBe(`/knowledge/files/${ID}?part=3#part-3`);
    expect(fileHref(ID, 3, 'pump & panel')).toBe(
      `/knowledge/files/${ID}?part=3&find=pump+%26+panel#part-3`,
    );
    expect(filesHref('pump & panel')).toBe('/knowledge?find=pump+%26+panel');
    expect(filesHref('')).toBe('/knowledge');
  });

  it('takes a place counted from 1 and an id, and nothing else', () => {
    expect(['1', '12', '0', '-1', '1.5', 'x', '', undefined].map(partParam)).toEqual([
      1,
      12,
      ...Array<undefined>(6).fill(undefined),
    ]);
    expect(partParam(['1', '2'])).toBeUndefined();
    expect(idParam(ID.toUpperCase())).toBe(ID);
    expect(idParam(`${ID}'`)).toBeUndefined();
  });

  it('reads what to show and passes over what it does not know', () => {
    expect(filesLook({ find: ' pump ', kind: 'pdf', company: '2' }, [1, 2])).toEqual({
      find: 'pump',
      kind: 'pdf',
      company: 2,
    });
    expect(filesLook({ company: 'group' }, [1]).company).toBe('group');
    expect(filesLook({ find: 'p', kind: 'zip', company: '3' }, [1, 2])).toEqual({
      find: '',
      kind: null,
      company: null,
    });
    expect(filesOf({ find: 'a'.repeat(300), kind: null, company: null }).query).toHaveLength(100);
  });
});

const marked = (text: string, find: string) =>
  markFound(text, find)
    .map((p) => (p.found ? `[${p.text}]` : p.text))
    .join('');

describe('the words found in a file', () => {
  it('marks them where a word begins, in any case, and keeps every letter', () => {
    expect(
      marked('If the pumps are not starting, call. A sump is no Pump.', 'pump not starting'),
    ).toBe('If the [pumps] are [not] [starting], call. A sump is no [Pump].');
  });

  it('marks no small word, and nothing when no other is left', () => {
    expect(marked('What is the plan for it', 'what is the')).toBe('What is the plan for it');
  });

  it('takes what a person typed as words, never as a pattern', () => {
    expect(marked('Cost (5 HP) a+b', '.* (5 hp) [a-z]')).toBe('Cost ([5] HP) a+b');
  });

  it('shows a long passage from a little before the first of them, between words', () => {
    const passage = `${'before '.repeat(60)}the pump stands still ${'after '.repeat(80)}`;
    const piece = foundPiece(passage, 'pump');
    expect(piece).toMatch(/^… before .*the pump stands still after .* …$/);
    expect(piece.length).toBeLessThan(300);
    expect(foundPiece('One\nline  only', 'pump')).toBe('One line only');
  });

  it('shows the start of a passage that has none of them', () => {
    expect(foundPiece('word '.repeat(100), 'pump')).toMatch(/^word .* …$/);
  });
});

it('names a new file after itself', () => {
  expect(nameOfFile('Pump_warranty 2027.pdf')).toBe('Pump warranty 2027');
  expect(nameOfFile('Rates 4.5 HP')).toBe('Rates 4.5 HP');
  expect(nameOfFile('.docx')).toBe('');
});
