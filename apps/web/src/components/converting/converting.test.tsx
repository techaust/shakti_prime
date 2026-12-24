import type { ConverterDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { afterReturn, afterSave } from '../calling/use-call-logging';
import { KeysHelp } from './keys-help';
import { ConvertersTable } from './team-table';

vi.mock('../../actions/calling', () => ({ dialNumber: vi.fn(), logCall: vi.fn() }));

function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const ID = '01990000-0000-7000-8000-00000000c001';
const NOW = '2030-03-05T10:00:00.000Z';

// The times come beside the page's own code, which a rendered string does not wait for.
vi.mock('../calling/parts-beside', () => import('../calling/near-time'));

describe('ConvertersTable, the team as its lead opens Converting', () => {
  const person = (over: Partial<ConverterDto> = {}): ConverterDto => ({
    userId: ID,
    name: 'Neha Gupta',
    entityId: 1,
    presence: 'present',
    late: 0,
    lateSince: null,
    held: 0,
    unsized: 0,
    quotesEnding: 0,
    openLeads: 12,
    maxOpen: null,
    ...over,
  });
  const table = (people: ConverterDto[], showCompany = false, inTeam = true) =>
    render(
      <ConvertersTable
        people={people}
        companies={{ 1: 'Shakti Supreme' }}
        showCompany={showCompany}
        inTeam={inTeam}
      />,
    );
  const { team } = en.converting;

  it('opens a converter by the name, in their company', () => {
    expect(table([person()])).toContain(`href="/converting?owner=${ID}&amp;company=1"`);
    expect(table([person()])).not.toContain('Shakti Supreme');
    expect(table([person()], true)).toContain('Shakti Supreme');
  });

  it('says when nobody is listed because the reader is in no team', () => {
    expect(table([])).toContain(team.emptyTitle);
    expect(table([], false, false)).toContain(en.common.notInTeam);
  });

  it('says who is on time and who is behind, with since when', () => {
    expect(table([person()])).toContain(team.onTime);
    const behind = table([person({ late: 2, lateSince: NOW, held: 1, unsized: 3 })]);
    expect(behind).not.toContain(team.onTime);
    expect(behind).toContain(team.dueSince);
    expect(behind).toContain('<time ');
  });

  it('says Away without a day, and never that a person who is away is on time', () => {
    const away = table([person({ presence: 'away' })]);
    expect(away).toContain(`>${team.away}<`);
    expect(away).not.toContain(team.onTime);
  });

  it('shows the limit of the leads held only where one is set', () => {
    expect(table([person()])).not.toContain('role="meter"');
    expect(table([person({ maxOpen: 40 })])).toContain('12 of 40');
  });
});

describe('KeysHelp', () => {
  it('lists every key of the workspace and opens only when asked', () => {
    const closed = render(<KeysHelp open={false} onToggle={() => undefined} />);
    expect(closed).not.toContain('<details open');
    const open = render(<KeysHelp open onToggle={() => undefined} />);
    expect(open).toContain('<details open');
    for (const sentence of Object.values(en.converting.keys.what)) {
      expect(open).toContain(sentence);
    }
  });
});

describe('afterSave (a call placed from the screen, once its outcome is saved)', () => {
  const call = {
    opportunityId: ID,
    providerCallId: '01990000-0000-7000-8000-00000000c006',
    startedAt: NOW,
    durationSeconds: 3,
    ended: true,
  };

  it('is done with the saved call, which the call bar then shows no more', () => {
    expect(afterSave({ dialled: call, saved: ['earlier'] }, call.providerCallId)).toEqual({
      dialled: undefined,
      saved: ['earlier', call.providerCallId],
    });
  });

  it('leaves a call placed since, or on another lead, while the save was on its way', () => {
    const other = {
      ...call,
      opportunityId: '01990000-0000-7000-8000-00000000c007',
      providerCallId: '01990000-0000-7000-8000-00000000c008',
      ended: false,
    };
    expect(afterSave({ dialled: other, saved: [] }, call.providerCallId)).toEqual({
      dialled: other,
      saved: [call.providerCallId],
    });
  });

  it('waits for its outcome again once the log is taken back or refused', () => {
    expect(
      afterReturn(
        { dialled: undefined, saved: ['earlier', call.providerCallId] },
        call.providerCallId,
      ),
    ).toEqual({ dialled: undefined, saved: ['earlier'] });
  });
});
