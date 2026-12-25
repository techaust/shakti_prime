import { newId, type PermissionGrant } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuoteLeads } from '../../../components/quotes/quote-leads';
import { QuotesList } from '../../../components/quotes/quotes-list';
import { ListFailed } from '../../../components/sales-lists/list-failed';
import { ViewTabs } from '../../../components/sales-lists/view-tabs';

// What the Quotes list and the page before a new quote ask for by their address, and what they say
// when it could not be read. The answers are stand-ins; the reads themselves are proved on the
// database (`packages/domain/tests/queries`).

const caller = vi.hoisted((): { principal: unknown } => ({ principal: undefined }));
const reads = vi.hoisted(() => ({
  listQuoteView: vi.fn(),
  listQuoteLeads: vi.fn(),
  loadQuoteForm: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: vi.fn(),
  useRouter: () => ({}),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: caller.principal,
      access: { entities: [{ entityId: 1, entityName: 'Shakti Supreme' }] },
    }),
}));
vi.mock('../../../actions/quotes', () => reads);
vi.mock('../../../actions/agents', () => ({ quoteSuggestion: vi.fn() }));
vi.mock('../../../actions/orders', () => ({
  listSalespeople: () => Promise.resolve({ ok: true, data: [] }),
}));

const { default: QuotesPage } = await import('./page');
const { default: NewQuotePage } = await import('./new/page');

/** The first element of the type given, wherever it stands in a page's tree. */
function find(node: ReactNode, type: unknown): { props: Record<string, unknown> } | undefined {
  if (Array.isArray(node)) {
    for (const one of node as ReactNode[]) {
      const found = find(one, type);
      if (found) return found;
    }
    return undefined;
  }
  if (node === null || typeof node !== 'object' || !('props' in node)) return undefined;
  const element = node as { type: unknown; props: { children?: ReactNode } };
  return element.type === type ? element : find(element.props.children, type);
}

const GRANTS: PermissionGrant[] = [
  { key: 'crm.lead.read', scope: 'own' },
  { key: 'crm.account.read', scope: 'own' },
  { key: 'sales.quote.create', scope: 'own' },
];
const failed = { ok: false, error: 'internal', reference: 'abc' };
const none = {
  ok: true,
  data: {
    items: [],
    nextCursor: null,
    searchCapped: false,
    counts: { follow_up: 0, not_sent: 0, waiting: 0, accepted: 0, all: 0 },
  },
};
const list = (params: Record<string, string> = {}) =>
  QuotesPage({ searchParams: Promise.resolve(params) });
const start = (params: Record<string, string> = {}) =>
  NewQuotePage({ searchParams: Promise.resolve(params) });

beforeEach(() => {
  caller.principal = { id: newId(), kind: 'user', entityIds: [1], permissions: GRANTS };
  reads.listQuoteView.mockReset().mockResolvedValue(none);
  reads.listQuoteLeads
    .mockReset()
    .mockResolvedValue({ ok: true, data: { ready: [], missing: [], more: false } });
  reads.loadQuoteForm.mockReset().mockResolvedValue({ ok: false, error: 'lead_missing' });
});

describe('the Quotes list', () => {
  it('that could not be read says so, never that there is none, and keeps its views', async () => {
    reads.listQuoteView.mockResolvedValue(failed);
    const tree = await list();
    expect(find(tree, ListFailed)?.props).toMatchObject({ failure: { reference: 'abc' } });
    expect(find(tree, EmptyState)).toBeUndefined();
    expect(find(tree, QuotesList)).toBeUndefined();
    const tabs = (tree as unknown as { props: { tabs: ReactNode } }).props.tabs;
    const views = find(tabs, ViewTabs)?.props.views as { count?: number }[];
    expect(views.map((v) => v.count)).toEqual(Array(5).fill(undefined));
  });

  it('opens on what needs a follow-up, and takes from the address only what it knows', async () => {
    await list();
    expect(reads.listQuoteView).toHaveBeenLastCalledWith({ view: 'follow_up', limit: 50 });
    await list({ view: 'accepted', q: ' ram ', by: 'nobody', sort: 'sideways' });
    expect(reads.listQuoteView).toHaveBeenLastCalledWith({ view: 'accepted', limit: 50, q: 'ram' });
  });
});

describe('who a new quote is for', () => {
  it('that could not be read says so, never that no lead is due', async () => {
    reads.listQuoteLeads.mockResolvedValue(failed);
    const tree = await start();
    expect(find(tree, ListFailed)?.props).toMatchObject({ failure: { reference: 'abc' } });
    expect(find(tree, QuoteLeads)).toBeUndefined();
  });

  it('opens the form of the lead an address names, and is not found for one out of reach', async () => {
    await expect(start({ company: '1', lead: newId() })).rejects.toThrow('not found');
    expect(reads.loadQuoteForm).toHaveBeenCalledOnce();
    expect(reads.listQuoteLeads).not.toHaveBeenCalled();
    // A form that could not be read is not a lead that does not exist.
    reads.loadQuoteForm.mockResolvedValue(failed);
    expect(find(await start({ company: '1', lead: newId() }), ListFailed)?.props).toMatchObject({
      failure: { reference: 'abc' },
    });
  });
});
