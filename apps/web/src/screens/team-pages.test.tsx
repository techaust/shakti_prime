import type { TeamQueueDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../messages/en.json';

// Calling and Converting opened on one person of the team, as a team lead of two companies: what
// the page asks for, and whose leads the list beside the open one says these are. The access and the actions are
// stand-ins; what they answer on real Postgres is in `tests/team-lead-across.test.ts`.

const [LEAD, CALLER] = ['e001', 'e002'].map((n) => `01990000-0000-7000-8000-00000000${n}`) as [
  string,
  string,
];
const view = vi.hoisted(() => ({ entityIds: [1, 2] }));
const asked = vi.hoisted(() => ({ team: [] as unknown[], leads: [] as unknown[] }));

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'calling' | 'converting') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('./access', () => ({
  companyNames: () => ({ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' }),
  screenAccess: () =>
    Promise.resolve({
      principal: { id: LEAD, entityIds: view.entityIds },
      access: {},
      can: () => true,
    }),
  screenTitle: () => ({}),
}));
vi.mock('../actions/calling', () => ({
  listCallQueue: (input: unknown) => {
    asked.leads.push(input);
    return Promise.resolve({ ok: true, data: { items: [], nextCursor: null, asOf: '' } });
  },
  listTeamQueues: (input: { entityId?: number }) => {
    asked.team.push(input);
    const rows = [1, 2].flatMap((entityId) => [
      { callerId: CALLER, callerName: 'Manju Kanwar', entityId },
      { callerId: LEAD, callerName: 'Sunita Shekhawat', entityId },
    ]) as TeamQueueDto[];
    const data = rows.filter((r) => input.entityId === undefined || r.entityId === input.entityId);
    return Promise.resolve({ ok: true, data });
  },
  loadCallingTeam: vi.fn(),
}));
vi.mock('../actions/leads-page', () => ({ loadLeadPage: vi.fn() }));
vi.mock('../actions/converting', () => ({
  loadConvertingBoard: (input: unknown) => {
    asked.leads.push(input);
    return Promise.resolve({ ok: true, data: { leads: [], actions: [] } });
  },
  loadConvertingTeam: (input: { entityId?: number }) => {
    asked.team.push(input);
    const people = [CALLER, LEAD].map((userId) => ({
      userId,
      name: userId === CALLER ? 'Manju Kanwar' : 'Sunita Shekhawat',
    }));
    return Promise.resolve({ ok: true, data: { people } });
  },
}));
vi.mock('../components/calling/calling-screen', () => ({ CallingScreen: () => null }));
vi.mock('../components/converting/converting-screen', () => ({ ConvertingScreen: () => null }));

const { default: CallingPage } = await import('../app/(bos)/calling/page');
const { default: ConvertingPage } = await import('../app/(bos)/converting/page');

beforeEach(() => {
  view.entityIds = [1, 2];
  asked.team = [];
  asked.leads = [];
});

const PAGES = [
  { name: 'Calling', Page: CallingPage, person: 'caller' },
  { name: 'Converting', Page: ConvertingPage, person: 'owner' },
] as const;

describe.each(PAGES)('$name, one person of the team', ({ Page, person }) => {
  /** Whose leads the list says it holds, for the person and the company of an address. */
  const shown = async (id: string | undefined, company?: string) => {
    const address = id === undefined ? { view: 'mine' } : { [person]: id, company };
    const page = (await Page({ searchParams: Promise.resolve(address) })) as ReactElement<{
      callerName?: string;
      ownerName?: string;
    }>;
    return page.props.callerName ?? page.props.ownerName;
  };

  it('names the company beside the name, and asks for that company’s team alone', async () => {
    expect(await shown(CALLER, '2')).toBe('Manju Kanwar in Shakti Motor Pumps');
    expect(await shown(CALLER, '1')).toBe('Manju Kanwar in Shakti Supreme');
    expect(asked.team).toEqual([{ entityId: 2 }, { entityId: 1 }]);
    expect(asked.leads).toEqual([
      expect.objectContaining({ entityId: 2 }),
      expect.objectContaining({ entityId: 1 }),
    ]);
  });

  it('keeps the company of one’s own row of the team', async () => {
    expect(await shown(LEAD, '1')).toBe('Sunita Shekhawat in Shakti Supreme');
    expect(asked.leads).toEqual([expect.objectContaining({ entityId: 1 })]);
    // One's own screen is of every company viewed, and asks nobody's name.
    asked.team = [];
    expect(await shown(undefined)).toBeUndefined();
    expect(await shown(LEAD)).toBeUndefined();
    expect(asked.team).toEqual([]);
    expect(asked.leads.slice(1)).toEqual([
      expect.not.objectContaining({ entityId: 1 }),
      expect.not.objectContaining({ entityId: 1 }),
    ]);
  });

  it('names no company while one is viewed', async () => {
    view.entityIds = [2];
    expect(await shown(CALLER, '2')).toBe('Manju Kanwar');
  });
});
