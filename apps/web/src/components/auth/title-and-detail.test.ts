import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { PUBLIC_ERROR_KEYS } from '../../auth/public-errors';
import { titleAndDetail } from './title-and-detail';

describe('titleAndDetail', () => {
  it('sets what happened apart from what to do', () => {
    expect(titleAndDetail("That code didn't work. Wait for the next one, then type it.")).toEqual({
      title: "That code didn't work",
      detail: 'Wait for the next one, then type it.',
    });
    expect(titleAndDetail('Only one sentence.')).toEqual({
      title: 'Only one sentence',
      detail: undefined,
    });
  });

  it('leaves a first line for every sentence a public page can show', () => {
    const errors: Record<string, unknown> = en.errors;
    for (const key of PUBLIC_ERROR_KEYS) {
      const sentence = errors[key];
      if (typeof sentence !== 'string') throw new Error(`errors.${key} is not one sentence`);
      const { title, detail } = titleAndDetail(sentence);
      expect({ key, title: title.length > 0 && !title.endsWith('.') }).toEqual({
        key,
        title: true,
      });
      expect(`${title}. ${detail ?? ''}`.trim()).toBe(sentence);
    }
  });
});
