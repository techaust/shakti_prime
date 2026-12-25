import type { ProjectBoardCountsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { StepsTab, type StepsTabProps } from './steps-tab';
import { ViewTabs } from './view-tabs';

// A page calls and offers a button only to whoever can act on it (docs/runs/phase7/vs-projects.md,
// findings S6 and S10); somebody who only reads is told how things stand.

vi.mock('../../actions/projects', () => ({ completeMilestone: vi.fn(), completeProject: vi.fn() }));
vi.mock('../../actions/subsidy', () => ({
  completeSubsidyInstallation: vi.fn(),
  completeSubsidySurvey: vi.fn(),
  deliverSubsidyMaterial: vi.fn(),
  enhanceSubsidyLoad: vi.fn(),
  openSubsidy: vi.fn(),
  sanctionSubsidyLoad: vi.fn(),
  signSubsidyAgreement: vi.fn(),
  signoffSubsidyQc: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const page = (screen: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {screen}
    </NextIntlClientProvider>,
  );

describe('the views of Projects', () => {
  const counts: ProjectBoardCountsDto = {
    attention: 4,
    going: 9,
    held: 1,
    finished: 2,
    contracts: 3,
  };
  const tabs = (projects: boolean, contracts: boolean) =>
    page(
      <ViewTabs
        view="going"
        readsCompany
        acts={{ projects, contracts }}
        query={{}}
        counts={counts}
      />,
    );

  it('call whoever writes projects, each to what they can do', () => {
    expect(tabs(true, true)).toMatch(/4 need you/);
    expect(tabs(true, true)).toMatch(/3 end soon or have ended/);
    expect(tabs(true, false)).toMatch(/4 need you/);
    expect(tabs(true, false)).not.toMatch(/end soon/);
  });

  it('tell a reader the numbers alone', () => {
    const read = tabs(false, false);
    expect(read).not.toMatch(/need you|end soon/);
    expect(read).toMatch(/>4</);
    expect(read).toMatch(/>3</);
  });
});

describe('the step a project is at', () => {
  const steps = (writes: boolean, state: 'pending' | 'rejected', visits?: unknown) =>
    page(
      <StepsTab
        {...({
          view: {
            project: {
              id: 'p',
              entityId: 1,
              flow: 'surya_ghar',
              state: 'active',
              milestones: [],
              createdAt: '2026-12-01T06:00:00.000Z',
              stateChangedAt: '2026-12-01T06:00:00.000Z',
            },
            people: [],
          },
          row: {
            id: 'p',
            entityId: 1,
            flow: 'surya_ghar',
            state: 'active',
            step: { key: 'feasibility', title: null, number: 3, total: 10 },
            waiting: { kind: 'approval_to_send', action: null, papers: [], own: false },
          },
          visits,
          subsidy: {
            flow: {
              stage: 'feasibility',
              gates: [
                { id: 'g', gate: 'feasibility', state, rejectionReason: 'No stamp', history: [] },
              ],
              registeredOn: null,
              feasibilityApprovedOn: null,
              netMeterInstalledOn: null,
              inspectedOn: null,
              subsidyCreditedOn: null,
            },
            requirements: [],
            people: [],
          },
          survey: undefined,
          papers: undefined,
          check: undefined,
          move: undefined,
          rights: { writes, manages: writes, decides: false },
          me: 'me',
          name: 'Suresh Jat',
          from: undefined,
        } as unknown as StepsTabProps)}
      />,
    );

  it('names whoever goes on its visit, and never somebody who cannot come', () => {
    const open = (needsSomebody: boolean) => ({
      open: [
        {
          subsidyStage: 'feasibility',
          startsAt: '2026-12-02T05:00:00.000Z',
          state: 'confirmed',
          who: 'Ravi Jat',
          needsSomebody,
        },
      ],
      lastDone: null,
    });
    expect(steps(true, 'pending', open(false))).toContain('02-12-2026, 10:30, Ravi Jat');
    const without = steps(true, 'pending', open(true));
    expect(without).toContain('02-12-2026, 10:30. Somebody else has to go on it.');
    expect(without).not.toContain('Ravi Jat');
  });

  it.each(['pending', 'rejected'] as const)(
    'offers the papers to whoever sends them: %s',
    (state) => {
      expect(steps(true, state)).toContain('/projects/1/p/send');
      expect(steps(false, state)).not.toContain('/projects/1/p/send');
      expect(steps(false, state)).toContain(
        en.projects.steps[state === 'pending' ? 'companyToSend' : 'companyReturned'],
      );
    },
  );
});
