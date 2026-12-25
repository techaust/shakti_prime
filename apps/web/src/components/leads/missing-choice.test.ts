import { describe, expect, it } from 'vitest';
import { withMissingChoice } from './missing-choice';

const needed = { 'site.type': 'Choose the kind of site.' };
const refused = (field?: string, error = 'validation_failed') => ({ error, field, attempt: 1 });

describe('a list that nobody chose from', () => {
  it('is named by its own sentence', () => {
    expect(withMissingChoice(refused('site.type'), needed)?.sentence).toBe(needed['site.type']);
  });

  it.each([
    ['a box that was typed in', refused('contact.phone')],
    ['a refusal of no field', refused()],
    ['a refusal with a sentence of its own', refused('site.type', 'referral_code_unknown')],
    ['a name every object has', refused('constructor')],
  ])('leaves %s as it is', (_, failure) => {
    expect(withMissingChoice(failure, needed)).toBe(failure);
  });

  it('has nothing to say while nothing failed', () => {
    expect(withMissingChoice(undefined, needed)).toBeUndefined();
  });
});
