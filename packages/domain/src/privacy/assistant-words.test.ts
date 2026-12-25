import {
  ASSISTANT_WORD_KEYS,
  ASSISTANT_WORDS,
  withoutAssistantWords,
  type AssistantWordsEntry,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AGENT_ACTION_TYPES } from '../ai/action-types';

// What an assistant's suggestion says about a person in words, and goes with their records: every
// key of every kind of action has its place, so a new one cannot be forgotten by an erasure.

interface JsonSchema {
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  type?: string;
  format?: string;
  enum?: unknown[];
  const?: unknown;
}

const jsonOf = (input: z.ZodType) =>
  z.toJSONSchema(input, { unrepresentable: 'any', io: 'input' }) as JsonSchema;

const branches = (s: JsonSchema): JsonSchema[] => [
  s,
  ...[...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.allOf ?? [])].flatMap(branches),
];

const keysOf = (s: JsonSchema): string[] => [
  ...new Set(branches(s).flatMap((b) => Object.keys(b.properties ?? {}))),
];

/** The texts under a key that any words can be written in: no id, time, choice or fixed value. */
const freeTexts = (s: JsonSchema, path: string): string[] =>
  branches(s).flatMap((b) => [
    ...(b.type === 'string' &&
    b.format === undefined &&
    b.enum === undefined &&
    b.const === undefined
      ? [path]
      : []),
    ...Object.entries(b.properties ?? {}).flatMap(([k, v]) => freeTexts(v, `${path}.${k}`)),
    ...(b.items === undefined ? [] : freeTexts(b.items, `${path}[]`)),
  ]);

/** What a kind's input has that its entry does not say, or says twice, or that is no longer there. */
function problems(name: string, input: z.ZodType, entry: AssistantWordsEntry | undefined) {
  if (entry === undefined) return [`${name}: no entry in ASSISTANT_WORDS`];
  const keys = keysOf(jsonOf(input));
  const named = [...entry.words, ...entry.codes];
  return [
    ...keys.filter((k) => !named.includes(k)).map((k) => `${name}.${k}: in neither list`),
    ...named.filter((k) => !keys.includes(k)).map((k) => `${name}.${k}: no such key`),
    ...named.filter((k, i) => named.indexOf(k) !== i).map((k) => `${name}.${k}: named twice`),
  ];
}

describe('ASSISTANT_WORDS', () => {
  it('names every key of every kind of action, once', () => {
    const found = Object.entries(AGENT_ACTION_TYPES).flatMap(([name, type]) =>
      problems(name, type.input, ASSISTANT_WORDS[name]),
    );
    expect(found, 'say whether the key holds words about a person (ASSISTANT_WORDS)').toEqual([]);
    expect(Object.keys(ASSISTANT_WORDS).sort()).toEqual(Object.keys(AGENT_ACTION_TYPES).sort());
  });

  it('calls no text a code but the names this system gives, a quantity and a sum', () => {
    const texts = Object.entries(AGENT_ACTION_TYPES).flatMap(([name, type]) =>
      branches(jsonOf(type.input)).flatMap((b) =>
        Object.entries(b.properties ?? {})
          .filter(([key]) => ASSISTANT_WORDS[name]?.codes.includes(key))
          .flatMap(([key, value]) => freeTexts(value, `${name}.${key}`)),
      ),
    );
    expect([...new Set(texts)].sort()).toEqual([
      'documents.request.create.stepKey',
      'messaging.template.request.templateName',
      'sales.quote.create.lines[].qty',
      'sales.quote.create.seen.grandTotal',
      'triage.pipeline.choose.pipelineKey',
    ]);
  });

  it('fails on a new kind and on a new key until each takes its place', () => {
    const input = z.object({ opportunityId: z.uuid(), remark: z.string() }).strict();
    expect(problems('crm.new', input, undefined)).toEqual(['crm.new: no entry in ASSISTANT_WORDS']);
    expect(problems('crm.new', input, { words: [], codes: ['opportunityId'] })).toEqual([
      'crm.new.remark: in neither list',
    ]);
  });
});

describe('withoutAssistantWords', () => {
  it('keeps the ids and choices, and names what it left out without its value', () => {
    expect(ASSISTANT_WORD_KEYS).toEqual(['body', 'facts', 'note', 'title']);
    expect(
      withoutAssistantWords({ threadId: 'a chat', body: 'Dear Asha', facts: { a: 1 } }),
    ).toEqual({ threadId: 'a chat', leftOut: ['body', 'facts'] });
    expect(withoutAssistantWords({ dueAt: 'a day' })).toEqual({ dueAt: 'a day' });
  });
});
