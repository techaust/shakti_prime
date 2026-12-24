// Ask the Business on screen (docs/03-roadmap-appendix/phase2.md §6.5): an answer as the screen
// shows it. The stored answer cites records as `[ref:<id>]` and marks each figure or citation the
// grounding filter took out as `[unsourced]` (`UNSOURCED` in packages/domain, which a test keeps
// equal); neither marker ever reaches a person as text: a citation becomes a numbered link to its
// source, a taken-out figure the catalogue's sentence. Pure functions; browser code takes only
// types from the contracts.

import type { AskSourceKind, AskSourceLabelDto } from '@shakti/contracts';
import type { Route } from 'next';
import { customerHref } from './customers';
import { fileHref, ruleHref } from './knowledge';
import { orderHref } from './orders';
import { quoteHref } from './quotes';

/** The filter's mark for what it took out (`UNSOURCED`). */
export const UNSOURCED_MARK = '[unsourced]';

/** One run of an answer's paragraph. */
export type AnswerPart =
  { kind: 'text'; text: string } | { kind: 'cite'; id: string } | { kind: 'unsourced' };

const MARKS = /\[ref:([0-9a-f-]{36})\]|\[unsourced\]/gi;

/** An answer as paragraphs of runs: text, a citation by id, or a figure taken out. */
export function answerParts(answer: string): AnswerPart[][] {
  return answer
    .split(/\n{2,}|\n(?=\s*(?:[-*•]|\d{1,2}[.)])\s)/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
    .map((paragraph) => {
      const parts: AnswerPart[] = [];
      let at = 0;
      for (const m of paragraph.matchAll(MARKS)) {
        if (m.index > at) parts.push({ kind: 'text', text: paragraph.slice(at, m.index) });
        const id = m[1];
        parts.push(
          id === undefined ? { kind: 'unsourced' } : { kind: 'cite', id: id.toLowerCase() },
        );
        at = m.index + m[0].length;
      }
      if (at < paragraph.length) parts.push({ kind: 'text', text: paragraph.slice(at) });
      return parts;
    });
}

/** Each cited record's number in the answer, in order of first citation, from 1. */
export function citationNumbers(answer: string): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const m of answer.matchAll(MARKS)) {
    const id = m[1]?.toLowerCase();
    if (id !== undefined && !numbers.has(id)) numbers.set(id, numbers.size + 1);
  }
  return numbers;
}

/** Which pages the reader opens, where that is not said by the record's own label. */
export interface SourceReader {
  /** They read the Playbook's own page (`knowledge.playbook.draft`). */
  playbook: boolean;
}

/**
 * Where a cited record opens, as the person may open it: its own page, or for an item and a stage
 * the list it stands in. None for a record they no longer read, or one with no page for them, which
 * is then shown as text.
 */
export function sourceHref(source: AskSourceLabelDto, reader: SourceReader): Route | undefined {
  if (source.label === null) return undefined;
  const { kind, id, entityId, accountId } = source;
  const customer =
    accountId === null
      ? undefined
      : entityId === null
        ? (`/customers/${accountId}` as Route)
        : customerHref(accountId, entityId);
  const byKind: Readonly<Record<AskSourceKind, Route | undefined>> = {
    quote: entityId === null ? undefined : quoteHref(entityId, id),
    sales_order: entityId === null ? undefined : orderHref(entityId, id),
    opportunity: customer,
    account: customer,
    knowledge_file: fileHref(id),
    playbook_directive: reader.playbook ? ruleHref(id) : undefined,
    pipeline_stage: '/leads/board',
    item: '/catalogue',
  };
  return byKind[kind];
}

/** A figure the answer gives, as a card: its words and the record its sentence cites, if any. */
export interface AnswerFigure {
  value: string;
  sourceId: string | undefined;
}

/**
 * A rupee amount with its magnitude word, as the filter reads it (`₹50 thousand`, `₹7k`, `₹1.2
 * lakh`), or a percentage. The stored answer's digits are ASCII: the filter wrote them so.
 */
const FIGURE =
  /₹\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:hundred|thousand|k|lakhs?|lacs?|crores?|cr|millions?|mn|billions?|bn)\b)?|\b\d[\d,]*(?:\.\d+)?\s?%/gi;

/**
 * The amounts in rupees and the percentages of an answer, as cards, each once, with the first
 * record cited in the same sentence. Only figures the filter passed are in the stored answer.
 */
export function answerFigures(answer: string): AnswerFigure[] {
  const out: AnswerFigure[] = [];
  const seen = new Set<string>();
  for (const sentence of answer.split(/(?<=[.!?])\s+|\n+/)) {
    const cited = /\[ref:([0-9a-f-]{36})\]/i.exec(sentence)?.[1]?.toLowerCase();
    for (const m of sentence.matchAll(FIGURE)) {
      const value = m[0].replace(/\s+/g, ' ').trim();
      if (seen.has(value)) continue;
      seen.add(value);
      out.push({ value, sourceId: cited });
    }
  }
  return out;
}

const CONVERSATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Ask's address with a conversation open, or with a new one. */
export const askHref = (conversationId?: string): string =>
  conversationId === undefined ? '/ask' : `/ask?conversation=${conversationId}`;

/** Ask with a question typed in its box, for the person to look at and ask. */
export const askAboutHref = (question: string): Route =>
  `/ask?question=${encodeURIComponent(question)}` as Route;

/** The question an address of Ask brings, no longer than the box takes. */
export function broughtQuestion(
  params: Readonly<Record<string, string | string[] | undefined>>,
  max: number,
): string {
  const { question } = params;
  return typeof question === 'string' ? question.slice(0, max) : '';
}

/** The conversation an address of Ask names, if it names one. */
export function askedConversation(
  params: Readonly<Record<string, string | string[] | undefined>>,
): string | undefined {
  const id = params.conversation;
  return typeof id === 'string' && CONVERSATION_ID.test(id) ? id : undefined;
}

/** An answer as plain words, for a screen reader's one sentence that it has come. */
export const spokenAnswer = (answer: string): string =>
  answer
    .replace(/\s*\[ref:[0-9a-f-]{36}\]/gi, '')
    .replaceAll(UNSOURCED_MARK, '…')
    .replace(/\s+/g, ' ')
    .trim();
