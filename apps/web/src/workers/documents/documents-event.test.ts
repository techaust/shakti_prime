import { DOCUMENT_REQUIREMENT_KEYS } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { documentsAskedWords } from './documents-event';

describe('the words of an ask for documents', () => {
  it('names each paper in the catalogue’s plain words, in the order asked', () => {
    expect(documentsAskedWords(['electricity_bill', 'site_photos'])).toBe(
      'your latest electricity bill, photos of the place where the system will go',
    );
  });

  it('has words for every paper a step can ask for, within a template value', () => {
    const all = documentsAskedWords(DOCUMENT_REQUIREMENT_KEYS);
    expect(all.split(', ')).toHaveLength(DOCUMENT_REQUIREMENT_KEYS.length);
    expect(all.length).toBeLessThanOrEqual(1024);
    expect(all).not.toMatch(/[\n\t]/);
  });
});
