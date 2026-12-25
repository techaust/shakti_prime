import type { ProjectViewDto, ProjectVisitsDto, VisitContactDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { ProjectBeside } from './project-beside';

const at = (ist: string) => new Date(`${ist}:00+05:30`).toISOString();
const PROJECT = '01990000-0000-7000-8000-00000000c504';
const SECOND = '01990000-0000-7000-8000-00000000c502';

const visit = {
  id: '01990000-0000-7000-8000-00000000c503',
  subsidyStage: null,
  stepKey: 'survey',
  stepTitle: null,
  who: 'Ravi',
  startsAt: at('2026-12-02T10:30'),
  endsAt: at('2026-12-02T11:30'),
  state: 'confirmed' as const,
  needsSomebody: false,
};
const none: ProjectVisitsDto = {
  projectId: PROJECT,
  projectNo: 'PRJ/0001',
  next: null,
  open: [],
  passed: [],
  lastDone: null,
};
const view = (state: ProjectViewDto['project']['state'], mapPoint: ProjectViewDto['mapPoint']) =>
  ({
    project: { id: PROJECT, entityId: 1, state, ownerId: null, assigneeIds: [] },
    people: [],
    customerName: 'Suresh Jat',
    village: 'Chomu',
    district: 'Jaipur',
    mapPoint,
  }) as unknown as ProjectViewDto;

function render({
  visits = none,
  state = 'active',
  mapPoint = null,
  contact = null,
  schedules = false,
}: {
  visits?: ProjectVisitsDto | undefined;
  state?: ProjectViewDto['project']['state'];
  mapPoint?: ProjectViewDto['mapPoint'];
  contact?: VisitContactDto | null;
  schedules?: boolean;
}): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ProjectBeside
        view={view(state, mapPoint)}
        visits={visits}
        contact={contact}
        customer={undefined}
        schedules={schedules}
      />
    </NextIntlClientProvider>,
  );
}

describe('what stands beside a project of its visits', () => {
  it('says who comes and when, and that a proposed visit is not confirmed yet', () => {
    const html = render({
      visits: {
        ...none,
        open: [
          visit,
          { ...visit, id: SECOND, subsidyStage: 'net_metering', who: null, state: 'proposed' },
        ],
      },
    });
    expect(html).toContain('02-12-2026, 10:30');
    expect(html).toContain('Site survey, by Ravi');
    expect(html).toContain('Net meter');
    expect(html.match(/Not confirmed yet/g)).toHaveLength(1);
    expect(html).not.toContain('No visit is booked.');
  });

  it('says of a visit whose person cannot come that somebody else has to go, and names nobody', () => {
    const html = render({ visits: { ...none, open: [{ ...visit, needsSomebody: true }] } });
    expect(html).toContain('Somebody else has to go on this visit.');
    expect(html).not.toContain('Ravi');
  });

  it('says that none is booked, with the last one done', () => {
    expect(render({})).toContain('No visit is booked.');
    const done = render({ visits: { ...none, lastDone: { ...visit, state: 'done' } } });
    expect(done).toContain('No visit is booked.');
    expect(done).toContain(
      'Site survey: the last visit was on 02-12-2026, 10:30 to 11:30, with Ravi.',
    );
  });

  it('says that a visit’s time has passed with nothing recorded, never that it is booked', () => {
    const html = render({
      visits: { ...none, passed: [visit, { ...visit, id: SECOND, state: 'proposed' }] },
    });
    expect(html).toContain('No visit is booked.');
    expect(html).toContain('with Ravi has passed and is not recorded as done.');
    expect(html).toContain('with Ravi has passed and was never confirmed.');
  });

  it('of an ended project names each visit left booked and where to cancel it, else says nothing', () => {
    expect(render({ state: 'cancelled', visits: { ...none, open: [visit] } })).toContain(
      'This project has ended, but this visit is still on the visit schedule. Cancel it there if nobody is going.',
    );
    expect(
      render({
        state: 'completed',
        visits: { ...none, open: [visit, { ...visit, id: SECOND }] },
      }),
    ).toContain('these visits are still on the visit schedule');
    expect(
      render({ state: 'completed', visits: { ...none, lastDone: { ...visit, state: 'done' } } }),
    ).not.toContain('Next visit');
  });

  it('links a visit’s day on the schedule only for whoever plans visits', () => {
    const visits = { ...none, open: [visit] };
    expect(render({ visits })).not.toContain('See the schedule');
    expect(render({ visits, schedules: true })).toContain('See the schedule');
  });
});

describe('what stands beside a project of its customer', () => {
  const phone = { e164: '+919800000001', mayCall: true };

  it('calls only a number that may be called, and says so of one that may not', () => {
    const calls = render({ contact: { phone } });
    expect(calls).toContain('href="tel:+919800000001"');
    const refused = render({
      contact: { phone: { ...phone, mayCall: false } },
    });
    expect(refused).not.toContain('tel:');
    expect(refused).toContain('asked not to be called.');
    expect(render({ contact: { phone: null } })).toContain('No phone number is saved.');
  });

  it('gives directions only to a saved point, in a tab that is told nothing else', () => {
    expect(render({})).not.toContain('Directions');
    const html = render({ mapPoint: { lat: 26.9, lng: 75.7 } });
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/href="https:[^"]*Suresh/);
  });
});
