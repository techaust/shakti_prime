import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { useMoveLeadsNotice } from './user-dialogs';

/** The notice once a run has moved `moved` leads of Ravi and left `remaining` the mover can see. */
function notice(moved: number, remaining: number, teamOnly: boolean): string {
  function Notice() {
    return useMoveLeadsNotice()({ entityId: 1, moved, remaining, teamOnly }, 'Ravi');
  }
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <Notice />
    </NextIntlClientProvider>,
  );
}

describe('the notice once somebody’s leads have moved', () => {
  it('says there were none only to whoever sees every lead of the company', () => {
    expect(notice(0, 0, false)).toBe('Ravi had no leads to move.');
    expect(notice(0, 0, true)).toBe(
      'You can see no leads to move from Ravi. Leads you cannot see may still be with them.',
    );
  });

  it('says that others may be left to whoever sees a part of them, with a team or without one', () => {
    expect(notice(2, 0, false)).toBe('2 leads moved from Ravi.');
    expect(notice(2, 0, true)).toBe(
      '2 leads moved from Ravi. Leads you cannot see may still be with Ravi.',
    );
    expect(notice(500, 3, true)).toBe(
      '500 leads moved from Ravi. 3 leads are still with Ravi. Run Move all leads again to move them. Leads you cannot see may still be with Ravi.',
    );
  });
});
