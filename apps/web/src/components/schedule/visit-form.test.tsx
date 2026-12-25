import type * as Ui from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { VisitForm, type VisitTarget } from './visit-form';

vi.mock('../../actions/schedule', () => ({
  checkScheduleVisit: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  suggestScheduleSlots: vi.fn(),
}));
vi.mock('../../actions/visits', () => ({ bookVisit: vi.fn() }));

// The dialog's parts draw only inside an open dialog in a browser, so its form is drawn plain here.
vi.mock('@shakti/ui', async (original) => {
  const plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ...(await original<typeof Ui>()),
    Dialog: plain,
    DialogContent: plain,
    DialogHeader: plain,
    DialogTitle: plain,
    DialogDescription: plain,
    DialogFooter: plain,
  };
});

const ENGINEER = '01990000-0000-7000-8000-00000000f501';
const MANAGER = '01990000-0000-7000-8000-00000000f502';
const CREW = '01990000-0000-7000-8000-00000000f503';
const ARCHIVED = '01990000-0000-7000-8000-00000000f506';
const PROJECT = '01990000-0000-7000-8000-00000000f504';
const NAMES = new Map([
  [ENGINEER, 'Ravi Meena'],
  [MANAGER, 'Sanjay Rathi'],
  [ARCHIVED, 'Crew two'],
]);

interface Who {
  engineerId: string | null;
  crewId: string | null;
}

const move = (who: Who, droppedOn?: Who): VisitTarget => ({
  mode: 'move',
  entityId: 1,
  slot: {
    id: '01990000-0000-7000-8000-00000000f505',
    projectId: PROJECT,
    ...who,
    startsAt: '2098-06-02T04:30:00.000Z',
    endsAt: '2098-06-02T05:30:00.000Z',
  },
  label: 'PRJ/0001: Site survey',
  ...(droppedOn === undefined
    ? {}
    : {
        dropped: {
          ...droppedOn,
          startsAt: '2098-06-03T04:30:00.000Z',
          endsAt: '2098-06-03T05:30:00.000Z',
          conflicts: [],
        },
      }),
});

/** The people and crews the form's first list offers, in order, the one it shows marked. */
function offered(target: VisitTarget): string[] {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <VisitForm
        target={target}
        assignees={{
          engineers: [{ id: ENGINEER, name: 'Ravi Meena' }],
          crews: [{ id: CREW, name: 'Crew one' }],
        }}
        today="2098-06-02"
        nameOf={(id) => NAMES.get(id) ?? 'Someone'}
        onClose={() => undefined}
        onDone={() => undefined}
      />
    </NextIntlClientProvider>,
  );
  const list = /<select[^>]*id="visit-who".*?<\/select>/s.exec(html)?.[0] ?? '';
  return [...list.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map(
    ([, attributes, name]) => `${attributes?.includes('selected') ? '> ' : ''}${name ?? ''}`,
  );
}

describe('who goes, in the visit form', () => {
  it('shows the visit’s own person, who is no Field Engineer, and adds nobody else', () => {
    expect(offered(move({ engineerId: MANAGER, crewId: null }))).toEqual([
      'Choose who goes',
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
  });

  it('shows the person a clashing drop asked for, and keeps the visit’s own', () => {
    const manager = { engineerId: MANAGER, crewId: null };
    const engineer = { engineerId: ENGINEER, crewId: null };
    expect(offered(move(engineer, manager))).toEqual([
      'Choose who goes',
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
    expect(offered(move(manager, engineer))).toEqual([
      'Choose who goes',
      '> Ravi Meena',
      'Sanjay Rathi',
      'Crew one',
    ]);
    expect(offered(move(manager, manager))).toEqual([
      'Choose who goes',
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
  });

  it('shows a crew archived since, by the name the board gives', () => {
    const archived = { engineerId: null, crewId: ARCHIVED };
    const shown = ['Choose who goes', 'Ravi Meena', 'Crew one', '> Crew two'];
    expect(offered(move(archived))).toEqual(shown);
    expect(offered(move({ engineerId: ENGINEER, crewId: null }, archived))).toEqual(shown);
  });

  it('offers a visit of an engineer or a crew the same people once', () => {
    expect(offered(move({ engineerId: ENGINEER, crewId: null }))).toEqual([
      'Choose who goes',
      '> Ravi Meena',
      'Crew one',
    ]);
    expect(offered(move({ engineerId: null, crewId: CREW }))).toEqual([
      'Choose who goes',
      'Ravi Meena',
      '> Crew one',
    ]);
  });

  it('offers a new visit the engineers and the crews, with nobody chosen', () => {
    expect(
      offered({
        mode: 'propose',
        entityId: 1,
        projectId: PROJECT,
        milestoneId: null,
        subsidyStage: null,
        label: 'PRJ/0001: Site survey',
      }),
    ).toEqual(['> Choose who goes', 'Ravi Meena', 'Crew one']);
  });
});
