import type { ProjectBoardRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { useWaitingWords } from './use-waiting-words';

function Detail({ row }: { row: ProjectBoardRowDto }) {
  return useWaitingWords().detail(row);
}
const detail = (kind: string, reason: string) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <Detail
        row={
          {
            waiting: { kind, reason, since: '2026-12-01T06:00:00.000Z' },
            flow: 'surya_ghar',
            step: { key: 'feasibility', title: null, number: 3, total: 10 },
            daysWaited: 24,
            late: false,
            daysLate: 0,
          } as unknown as ProjectBoardRowDto
        }
      />
    </NextIntlClientProvider>,
  );

// Finding S11 of docs/runs/phase7/vs-projects.md.
describe('a reason in somebody’s own words', () => {
  it.each(['approval_returned', 'check_returned'])(
    'ends before the next sentence begins: %s',
    (kind) => {
      expect(detail(kind, 'The name is not that on the application ')).toContain(
        'on the application. It has waited for 24 days.',
      );
      expect(detail(kind, 'Is this the right name?')).toContain('right name? It has waited');
      expect(detail(kind, 'No stamp.')).toContain('No stamp. It has waited');
    },
  );
});
