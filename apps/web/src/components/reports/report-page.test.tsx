import type { PermissionGrant, PermissionKey, Principal } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ScreenAccess } from '../../screens/access';

// The page around a report's figures (docs/runs/phase7/vs-insight.md, review F2, F6, F9 and F10): the
// one clock of its days, the choices it offers, what an empty stock report says and whom the
// browser's tab names a report to. The figures themselves are in `reports.test.tsx`.

const asked = vi.hoisted(() => ({
  /** Moves the clock on by this much whenever the page waits for something. */
  step: 0,
  read: vi.fn<(input: { today?: string }) => Promise<unknown>>(),
  before: vi.fn<(input: { today?: string }) => Promise<unknown>>(),
  confirmed: vi.fn<(input: { today?: string }) => Promise<unknown>>(),
  rows: vi.fn(),
  screen: undefined as ScreenAccess | undefined,
}));

// Drawn alone here, with no frame round it to compare with.
vi.mock('../shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/reports/funnel',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found');
  },
  redirect: () => {
    throw new Error('moved');
  },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'reportPages') => {
    vi.setSystemTime(Date.now() + asked.step);
    return Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace }));
  },
}));
vi.mock('../../actions/reports', () => ({
  readLeadsAndOrders: asked.read,
  readLeadsAndOrdersBefore: asked.before,
  readOrdersConfirmed: asked.confirmed,
}));
vi.mock('../../actions/inventory-reports', () => ({
  readBackorders: asked.rows,
  readMovements: asked.rows,
  readPurchaseOrderReport: asked.rows,
  readStockOnHand: asked.rows,
}));
vi.mock('../../actions/inventory', () => ({
  listHubs: () => Promise.resolve({ ok: true, data: { hubs: [] } }),
}));
vi.mock('../../screens/reports-access', () => ({
  reportsAccess: () => Promise.resolve(asked.screen),
  reportsTitle: (title: string) => ({ title }),
}));

const { PeriodReportPage } = await import('./period-report-page');
const { StockReportPage } = await import('./stock-report-page');
const { daysOf } = await import('./report-page');
const { generateMetadata } = await import('../../app/(bos)/reports/[report]/page');

/** Somebody of Shakti Supreme alone, who holds these for the whole company. */
function screenOf(...keys: PermissionKey[]): ScreenAccess {
  const grants: PermissionGrant[] = keys.map((key) => ({ key, scope: 'entity' }));
  return {
    principal: { entityIds: [1], permissions: grants } as unknown as Principal,
    access: {
      entities: [{ entityId: 1, entityName: 'Shakti Supreme', grants }],
    } as unknown as ScreenAccess['access'],
    activeEntityId: 1,
    can: (key) => keys.includes(key),
  };
}

async function sent(page: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {page}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => {
  asked.step = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-24T12:00:00+05:30');
  const refused = { ok: false, error: 'internal' };
  asked.read.mockReset().mockResolvedValue(refused);
  asked.before.mockReset().mockResolvedValue(refused);
  asked.confirmed.mockReset().mockResolvedValue(refused);
  asked.rows.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the days of a page', () => {
  it('are those it was opened on, in its header and in each read, though midnight passes', async () => {
    vi.setSystemTime('2026-12-31T23:59:59+05:30');
    asked.step = 1_000;
    const page = await sent(
      <PeriodReportPage
        report="funnel"
        screen={screenOf('reports.read', 'crm.lead.read')}
        query={{}}
      />,
    );
    expect(page).toContain('01-12-2026');
    expect(page).toContain('31-12-2026');
    expect(page).not.toMatch(/2027/);
    for (const read of [asked.read, asked.before, asked.confirmed]) {
      expect(read).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ period: 'this_month', today: '2026-12-31' }),
      );
    }
  });

  it('are two dates and nothing else, which Choose dates puts in the address', () => {
    expect(daysOf({ period: 'this_month', from: '', to: '' }, new Date())).toStrictEqual({
      from: '2026-12-01',
      to: '2026-12-24',
    });
  });
});

describe('a stock report', () => {
  const STOCK = screenOf('reports.read', 'inventory.stock.read');
  const page = (
    report: Parameters<typeof StockReportPage>[0]['report'],
    query: Parameters<typeof StockReportPage>[0]['query'] = {},
  ) =>
    sent(<StockReportPage report={report} screen={STOCK} mayExport={() => false} query={query} />);
  const none = (report: string) => {
    asked.rows.mockResolvedValue({
      ok: true,
      data: { report, entityId: 1, rows: [], nextCursor: null, valueVisible: false },
    });
  };

  it('with nothing to choose offers no choices', async () => {
    none('backorders');
    const orders = await page('backorders');
    expect(orders).toContain('No order waits for stock.');
    expect(orders).not.toContain('What this report shows');
    none('stock_on_hand');
    expect(await page('stock_on_hand')).toContain('What this report shows');
  });

  it('says what is not there, and names the filters only where one is set', async () => {
    none('stock_on_hand');
    const all = await page('stock_on_hand');
    expect(all).toContain('No stock is recorded here yet.');
    expect(all).not.toContain('Nothing matches these filters.');
    const some = await page('stock_on_hand', { category: 'cable' });
    expect(some).toContain('Nothing matches these filters.');
    expect(some).not.toContain('No stock is recorded here yet.');
    none('movements');
    expect(await page('movements')).toContain('No stock moved in these days.');
    // These two list drafts, not items: an item can be low with no draft, and a draft be an alert.
    none('purchase_orders');
    expect(await page('purchase_orders', { view: 'reorder_alerts' })).toContain(
      'No reorder alert is open.',
    );
    expect(await page('purchase_orders', { view: 'awaiting_approval' })).toContain(
      'Besides the reorder alerts, no purchase order waits for approval.',
    );
  });
});

describe('the browser tab', () => {
  const title = async (report: string, screen: ScreenAccess) => {
    asked.screen = screen;
    return generateMetadata({ params: Promise.resolve({ report }) });
  };

  it('names a report to whoever may read it, and to nobody else', async () => {
    const manager = screenOf('reports.read', 'crm.lead.read', 'projects.read');
    expect(await title('project_cycle', manager)).toEqual({ title: 'Days for each project step' });
    const store = screenOf('inventory.stock.read');
    for (const report of ['project_cycle', 'funnel', 'loan_status']) {
      expect(await title(report, store), report).toEqual({});
    }
  });
});
