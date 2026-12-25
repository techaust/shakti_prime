import type { TargetsGridDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { targetDays } from './target-days';

// The days of a Targets grid in words (docs/runs/phase7/vs-insight.md point 9).

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'targets') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));

const days = (period: TargetsGridDto['period'], startsOn: string, lastStartsOn: string) =>
  targetDays({ period, startsOn, lastStartsOn } as TargetsGridDto, 'Shakti Supreme');

it('names a month, a week and a day, and the one before each', async () => {
  expect(await days('month', '2027-01-01', '2026-12-01')).toEqual({
    company: 'Shakti Supreme',
    words: 'January 2027',
    lastWords: 'December',
    start: '01-01-2027',
    lastStart: '01-12-2026',
  });
  const week = await days('week', '2026-12-21', '2026-12-14');
  expect([week.words, week.lastWords]).toEqual([
    'the week from 21-12-2026',
    'the week from 14-12-2026',
  ]);
  const day = await days('day', '2026-12-24', '2026-12-23');
  expect([day.words, day.lastWords]).toEqual(['24-12-2026', '23-12-2026']);
});
