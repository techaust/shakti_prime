import type { AskSourceKind } from '@shakti/contracts';
import { UNSOURCED } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import {
  answerFigures,
  answerParts,
  citationNumbers,
  sourceHref,
  spokenAnswer,
  UNSOURCED_MARK,
} from './ask';
import { askedConversation, askHref } from './ask-address';

const A = '01990000-0000-7000-8000-00000000a001';
const B = '01990000-0000-7000-8000-00000000a002';

describe('an answer on screen', () => {
  it('reads the filter’s own mark', () => {
    expect(UNSOURCED_MARK).toBe(UNSOURCED);
  });

  it('turns citations into links and a taken-out figure into its own part, never raw text', () => {
    const parts = answerParts(`The quote [ref:${A}] is for [unsourced].\n\nThe lead [ref:${B}].`);
    expect(parts).toEqual([
      [
        { kind: 'text', text: 'The quote ' },
        { kind: 'cite', id: A },
        { kind: 'text', text: ' is for ' },
        { kind: 'unsourced' },
        { kind: 'text', text: '.' },
      ],
      [
        { kind: 'text', text: 'The lead ' },
        { kind: 'cite', id: B },
        { kind: 'text', text: '.' },
      ],
    ]);
    const text = parts
      .flat()
      .flatMap((p) => (p.kind === 'text' ? [p.text] : []))
      .join('');
    expect(text).not.toMatch(/\[ref:|\[unsourced\]/);
  });

  it('writes a rupee amount with its commas, wherever it is read, and nothing else', () => {
    const answer = `Orders come to ₹893114.98 [ref:${A}], in 2026 of 12345 units, ₹1,20,000 or ₹950.`;
    const shown = 'Orders come to ₹8,93,114.98';
    expect(answerParts(answer)[0]?.[0]).toEqual({ kind: 'text', text: `${shown} ` });
    expect(answerParts('₹1200 and ₹12345678')[0]).toEqual([
      { kind: 'text', text: '₹1,200 and ₹1,23,45,678' },
    ]);
    expect(answerFigures(answer).map((f) => f.value)).toEqual([
      '₹8,93,114.98',
      '₹1,20,000',
      '₹950',
    ]);
    expect(spokenAnswer(answer)).toBe(`${shown}, in 2026 of 12345 units, ₹1,20,000 or ₹950.`);
  });

  it('keeps each list line its own paragraph', () => {
    expect(answerParts('Open leads:\n1. Six in New\n2. Two in Qualified')).toHaveLength(3);
  });

  it('numbers the cited records in order of first citation', () => {
    expect([...citationNumbers(`[ref:${B}] [ref:${A}] [ref:${B}]`)]).toEqual([
      [B, 1],
      [A, 2],
    ]);
  });

  it('opens each kind of record where the person may open it, and nothing they can no longer read', () => {
    const base = { entityId: 2, accountId: B, label: 'SS/Q/2026-27/0012' };
    const opens = (kind: AskSourceKind, over: object = {}, playbook = false) =>
      sourceHref({ ...base, kind, id: A, ...over }, { playbook });
    expect(opens('quote')).toBe(`/quotes/2/${A}`);
    expect(opens('sales_order')).toBe(`/orders/2/${A}`);
    expect(opens('opportunity')).toBe(`/customers/${B}?company=2`);
    expect(opens('account', { entityId: null })).toBe(`/customers/${B}`);
    expect(opens('knowledge_file')).toBe(`/knowledge/files/${A}`);
    // An item and a stage have no page of their own: the list they stand in.
    expect(opens('item')).toBe('/catalogue');
    expect(opens('pipeline_stage')).toBe('/leads/board');
    // A rule opens for those who read the Playbook; for others it is text.
    expect(opens('playbook_directive')).toBeUndefined();
    expect(opens('playbook_directive', {}, true)).toBe(`/knowledge/playbook?rule=${A}`);
    expect(opens('quote', { label: null })).toBeUndefined();
  });

  it('is said aloud in plain words, without its marks', () => {
    expect(spokenAnswer(`Three leads [ref:${A}].\n\nWorth [unsourced].`)).toBe(
      'Three leads. Worth ….',
    );
  });

  it('keeps an amount’s magnitude word on its card', () => {
    expect(answerFigures('Sales were ₹50 thousand and ₹7k.').map((f) => f.value)).toEqual([
      '₹50 thousand',
      '₹7k',
    ]);
  });

  it('shows rupee amounts and percentages as cards with the record their sentence cites', () => {
    expect(
      answerFigures(
        `The quote [ref:${A}] is for ₹1,20,000. Calls are at 80% of target. Again ₹1,20,000.`,
      ),
    ).toEqual([
      { value: '₹1,20,000', sourceId: A },
      { value: '80%', sourceId: undefined },
    ]);
  });
});

describe('the open conversation in the address of Ask', () => {
  const id = '01990000-0000-7000-8000-00000000d001';

  it('is read back as it was written', () => {
    expect(askHref()).toBe('/ask');
    expect(askHref(id)).toBe(`/ask?conversation=${id}`);
    const url = new URL(askHref(id), 'https://example.test');
    expect(askedConversation(Object.fromEntries(url.searchParams))).toBe(id);
  });

  it('is ignored when it is missing, repeated or not an id', () => {
    for (const conversation of [undefined, [id, id], '', '1', `${id}'--`, '../admin']) {
      expect(askedConversation({ conversation })).toBeUndefined();
    }
  });
});
