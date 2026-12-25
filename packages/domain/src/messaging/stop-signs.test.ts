import { describe, expect, it } from 'vitest';
import {
  LOCAL_STOP_KEYS,
  readStopKeys,
  stopKeyProblems,
  stopKeys,
  stopSignsJson,
  stopSignsOf,
} from './stop-signs';

// The sign a stopped number is remembered by (docs/07-security.md §5). The phrases below are words, so
// that the scan of the repository never takes one for a real secret.
const OLD = { id: 'old', phrase: 'the phrase that signed before today, in words' };
const NOW = { id: 'now', phrase: 'the phrase that signs from today on, in words' };
const listOf = (...keys: { id: string; phrase: string }[]) =>
  keys.map((k) => `${k.id}:${k.phrase}`).join(',');

describe('the sign of a number', () => {
  it('is one, however the number is written', () => {
    const signs = [
      '+919876543210',
      '919876543210',
      '09876543210',
      '98765 43210',
      '+91 98765-43210',
      '00919876543210',
    ].map((n) => stopSignsOf(n, [NOW])[0]?.[1]);
    expect(new Set(signs).size).toBe(1);
    expect(signs[0]).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('differs by number and by secret, holds no digit of the number in a row, and names its secret', () => {
    const [mine] = stopSignsOf('+919876543210', [NOW]);
    expect(stopSignsOf('+919876543211', [NOW])[0]?.[1]).not.toBe(mine?.[1]);
    expect(stopSignsOf('+919876543210', [OLD])[0]?.[1]).not.toBe(mine?.[1]);
    expect(mine?.[0]).toBe('now');
    expect(mine?.[1]).not.toContain('98765');
  });

  it('keeps a number of another country apart from an Indian one with the same digits', () => {
    expect(stopSignsOf('+6591234567', [NOW])).not.toEqual(stopSignsOf('+916591234567', [NOW]));
  });

  it('is made by each secret, the one that signs today first', () => {
    expect(stopSignsOf('+919876543210', [NOW, OLD]).map(([id]) => id)).toEqual(['now', 'old']);
  });

  it('is handed over by the id of its row, never with the number', () => {
    const json = stopSignsJson([{ id: 'a-phone', e164: '+919876543210' }]);
    expect(Object.keys(JSON.parse(json) as object)).toEqual(['a-phone']);
    expect(json).not.toContain('9876543210');
  });

  it('is refused for what is no phone number, without repeating it', () => {
    expect(() => stopSignsOf('12345', [NOW])).toThrow('a number to sign is not a phone number');
  });
});

describe('WHATSAPP_STOP_KEYS', () => {
  it('lists the one that signs first and the others after it', () => {
    expect(readStopKeys(listOf(NOW, OLD))).toEqual({ keys: [NOW, OLD] });
  });

  it.each([
    ['no id', 'a phrase alone'],
    ['a capital in the id', 'New:a phrase'],
    ['an empty secret', 'now:'],
    ['a comma too many', `${listOf(NOW)},`],
    ['one id twice', listOf(NOW, { ...OLD, id: 'now' })],
    ['one secret twice', listOf(NOW, { ...NOW, id: 'old' })],
  ])('is refused with %s', (_, value) => {
    expect(readStopKeys(value)).toHaveProperty('problem');
    expect(stopKeyProblems(value)).toHaveLength(1);
    expect(() => stopKeys({ NODE_ENV: 'test', WHATSAPP_STOP_KEYS: value })).toThrow(
      'WHATSAPP_STOP_KEYS',
    );
  });

  it('names no secret in a problem', () => {
    const short = 'now:tiny words';
    expect(stopKeyProblems(short).join()).not.toContain('tiny');
    expect(stopKeyProblems(short)).toHaveLength(1);
    expect(stopKeyProblems(LOCAL_STOP_KEYS)).toHaveLength(1);
    expect(stopKeyProblems(listOf(NOW, OLD))).toEqual([]);
  });

  it('is the published phrase only where nothing is hosted, and stops a hosted process that has none', () => {
    const missing = 'WHATSAPP_STOP_KEYS is missing or cannot be read';
    expect(stopKeys({ NODE_ENV: 'development' })[0].id).toBe('local');
    expect(stopKeys({ NODE_ENV: 'production', BOS_ENVIRONMENT: 'local' })[0].id).toBe('local');
    expect(() => stopKeys({ NODE_ENV: 'production' })).toThrow(missing);
    expect(() => stopKeys({ NODE_ENV: 'production', BOS_ENVIRONMENT: 'production' })).toThrow(
      missing,
    );
    expect(() => stopKeys({ NODE_ENV: 'development', BOS_HOSTING: 'amplify' })).toThrow(missing);
    expect(() =>
      stopKeys({
        NODE_ENV: 'production',
        BOS_ENVIRONMENT: 'local',
        AWS_LAMBDA_FUNCTION_NAME: 'x',
      }),
    ).toThrow(missing);
  });
});
