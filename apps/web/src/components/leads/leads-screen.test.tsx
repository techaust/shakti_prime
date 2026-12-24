// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { LeadRow } from '../../screens/lead-rows';
import { LeadsScreen } from './leads-screen';

// The leads list as the server sends it and as the browser takes it over: why a lead has its score
// is written when a person asks, so a full page of leads stays inside its weight (WEB-1).

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock('../../actions/crm', () => ({ listLeads: vi.fn() }));
vi.mock('../../actions/profile', () => ({
  deleteView: vi.fn(),
  listSavedViews: vi.fn(),
  saveView: vi.fn(),
}));

const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;
const row: LeadRow = {
  id: id('f001'),
  entityId: 1,
  accountId: id('f002'),
  customer: 'Kamla Meena',
  contact: 'Kamla Meena',
  phone: '+919876540001',
  callable: true,
  stageId: id('f003'),
  state: 'open',
  score: 65,
  reasons: [{ factor: 'source', points: 15 }],
  scoreChangedAt: '2026-12-01T05:00:00.000Z',
  scoreChangedBy: { kind: 'person', name: 'Sanjay Rathi' },
  updatedAt: '2026-12-02T05:00:00.000Z',
};
const unmoved: LeadRow = { ...row, id: id('f004'), score: 50, reasons: [], scoreChangedAt: null };

const screen = (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
    <LeadsScreen
      initial={{ items: [row, unmoved], nextCursor: null }}
      stages={{ [id('f003')]: 'Qualified' }}
      companies={{ 1: 'Shakti Supreme' }}
      showCompany={false}
      canAdd
    />
  </NextIntlClientProvider>
);

let host: HTMLElement;
let root: Root;
const scoreOf = (n: number) => {
  const cell = host.querySelectorAll('table details').item(n) as HTMLDetailsElement;
  return { cell, reasons: () => [...cell.querySelectorAll('li')].map((li) => li.textContent) };
};
const open = (cell: HTMLDetailsElement) =>
  act(async () => {
    cell.open = true;
    await new Promise((done) => setTimeout(done, 0));
  });
const takeOver = () => {
  act(() => {
    root = hydrateRoot(host, screen);
  });
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  // A computer's screen, which draws the table.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  host = document.createElement('div');
  document.body.append(host);
  host.innerHTML = renderToString(screen);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

describe('a customer’s number in the leads list', () => {
  it('opens the lead, where Call asks every rule, and dials nobody', () => {
    takeOver();
    const first = [...host.querySelectorAll('button')].find((b) =>
      b.textContent.includes('98765 40001'),
    );
    act(() => {
      first?.click();
    });
    expect(push).toHaveBeenCalledWith(`/leads/1/${row.id}?tab=calls`);
    expect(host.querySelector('a[href^="tel:"]')).toBeNull();
  });
});

describe('why a lead has its score', () => {
  it('is not sent with the page, and is written when the score is opened', async () => {
    expect(host.textContent).toContain('Qualified');
    expect(scoreOf(0).reasons()).toEqual([]);
    takeOver();
    expect(scoreOf(0).reasons()).toEqual([]);

    await open(scoreOf(0).cell);
    expect(scoreOf(0).reasons()).toEqual([
      'Where the lead came from: +15 points',
      'Last changed 01-12-2026 10:30 by Sanjay Rathi',
    ]);
    await open(scoreOf(1).cell);
    expect(scoreOf(1).reasons()).toEqual([en.leads.score.base]);
  });

  it('is written too when the score was opened before the page took over', async () => {
    scoreOf(0).cell.open = true;
    await act(async () => {
      root = hydrateRoot(host, screen);
      await Promise.resolve();
    });
    expect(scoreOf(0).reasons()).toHaveLength(2);
  });
});
