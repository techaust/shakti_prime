// @vitest-environment jsdom
import type { ImportJobDto, ImportReconciliationDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import en from '../../../messages/en.json';
import { rowParts, screenKind } from '../../screens/import-wizard';
import type { JobMoreItem } from './job-more';

// Adding answers with the job at its check again when a customer or vendor a row may be came since
// the rows were checked (`imports.job.commit`): the screen says so, over the rows as read again.

const server = vi.hoisted((): { answer: unknown; progress: unknown; replace: Mock } => ({
  answer: undefined,
  progress: undefined,
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: server.replace }),
  usePathname: () => '/imports/1/x',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../actions/crm', () => ({ leadFormOptions: vi.fn() }));
vi.mock('../../actions/imports', () => ({
  getImportReconciliation: vi.fn(),
  commitImportJob: () => Promise.resolve(server.answer),
  getImportJob: () => Promise.resolve(server.progress),
  listImportRows: vi.fn(),
  mapImportJob: vi.fn(),
  previewImportJob: vi.fn(),
  rollbackImportJob: vi.fn(),
  discardImportJob: vi.fn(),
}));

// The menu draws its lines when it opens; here they are drawn at once.
vi.mock('./job-more', () => ({
  JobMore: ({ items }: { items: readonly JobMoreItem[] }) => (
    <menu>{items.map((item) => `more:${typeof item === 'string' ? item : item.id} `)}</menu>
  ),
}));

const { CheckStep } = await import('./check-step');
const { AddingStep } = await import('./adding-step');
const { LeftStep } = await import('./end-step');
const { SentBackMemory } = await import('./sent-back');

const ID = '01990000-0000-7000-8000-00000000d001';
const at = '2026-12-23T06:00:00.000Z';
const job: ImportJobDto = {
  id: ID,
  entityId: 1,
  kind: 'vendors',
  state: 'previewed',
  file: { id: ID, name: 'vendors.csv', size: 100, deletedAt: null },
  format: 'csv',
  templateId: null,
  columns: ['Vendor'],
  mapping: { columns: { vendorName: 'Vendor' }, defaults: {} },
  totalRows: 2,
  validRows: 2,
  invalidRows: 0,
  skippedRows: 0,
  committedRows: 0,
  failedBatch: null,
  entityIds: [1],
  leftOutColumns: [],
  maskedValues: 0,
  purgedAt: null,
  createdBy: ID,
  createdAt: at,
  updatedAt: at,
};

let root: Root;
let host: HTMLElement;

/** The counts of the job's rows, as the page reads them with it. */
function countsOf(one: ImportJobDto): ImportReconciliationDto {
  const waiting = one.validRows - one.committedRows;
  return {
    jobId: one.id,
    entityId: one.entityId,
    kind: one.kind,
    state: one.state,
    fileRows: one.totalRows,
    rowsIn: one.totalRows,
    created: one.committedRows,
    attached: 0,
    skipped: one.skippedRows,
    refused: one.invalidRows,
    waiting,
    undone: 0,
    kept: 0,
    suggested: waiting,
    refusedByReason: [],
  };
}

/** The page as the server renders it for the job: its step, starting anew with each change of it. */
function show(over: Partial<ImportJobDto> = {}): void {
  const one = { ...job, ...over };
  const key = `${one.state}-${one.updatedAt}`;
  const props = {
    job: one,
    kind: screenKind(one.kind),
    company: 'Shakti Supreme',
    may: 'yes' as const,
  };
  const counts = countsOf(one);
  const step =
    one.state === 'committing' ? (
      <AddingStep key={key} {...props} />
    ) : one.purgedAt !== null ? (
      <LeftStep key={key} {...props} />
    ) : (
      <CheckStep
        key={key}
        {...props}
        reconciliation={counts}
        view={rowParts(one, counts)[0]?.view ?? 'valid'}
        rows={{ rows: [], nextAfter: null, customers: {}, vendors: {} }}
      />
    );
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <SentBackMemory key={one.id}>{step}</SentBackMemory>
      </NextIntlClientProvider>,
    );
  });
}

/** Presses the last button of this name: the question's, once it is open. */
async function press(name: string): Promise<void> {
  const button = [...document.querySelectorAll('button')].filter((b) => b.textContent === name);
  expect(button.length, name).toBeGreaterThan(0);
  await act(async () => {
    button.at(-1)?.click();
    await Promise.resolve();
  });
}
/** Adds the rows by the button of this name, and by the question's of the same name behind it. */
async function add(name: string, answer: unknown): Promise<void> {
  server.answer = answer;
  await press(name);
  await opened(name);
  await press(name);
}
/** The question draws once its own code is there. */
async function opened(name: string): Promise<void> {
  await vi.waitFor(async () => {
    await act(() => Promise.resolve());
    const question = document.querySelector('[role="alertdialog"]');
    expect([...(question?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toContain(
      name,
    );
  });
}
const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
const words = en.imports.check.sentBack;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // The rows' list asks how wide the screen is, which jsdom does not know: a computer's.
  window.matchMedia = () =>
    ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as never;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  server.replace.mockClear();
  act(() => {
    root.unmount();
  });
  host.remove();
});

describe('an import whose rows come back to be looked at when they are added', () => {
  const later = '2026-12-23T06:05:00.000Z';

  it('says why nothing was added, and still does once the page is read again', async () => {
    show();
    expect(alerts()).toEqual([]);
    await add('Add 2 vendors', { ok: true, data: { ...job, updatedAt: later } });
    show({ updatedAt: later });
    expect(alerts()).toEqual([`${words.title}${words.vendor}`]);
    expect(host.textContent).toContain('Add 2 vendors');
    expect(host.textContent).toContain('Nothing is added yet.');
    // The rows it is about are the ones the page opens on.
    expect(server.replace.mock.calls).toEqual([
      [`/imports/1/${ID}?rows=suggested`, { scroll: false }],
    ]);
  });

  it('says it of customers for a file of customers or leads', async () => {
    for (const [kind, name] of [
      ['accounts', 'Add 2 customers'],
      ['leads', 'Add 2 leads'],
    ] as const) {
      show({ kind });
      await add(name, { ok: true, data: { ...job, kind, updatedAt: later } });
      show({ kind, updatedAt: later });
      expect(alerts()).toEqual([`${words.title}${words.customer}`]);
    }
  });

  it('says it as well when every row was left out while adding went on', async () => {
    server.replace.mockClear();
    vi.useFakeTimers();
    show({ state: 'committing' });
    server.progress = { ok: true, data: { ...job, updatedAt: later } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    vi.useRealTimers();
    show({ updatedAt: later });
    expect(alerts()).toEqual([`${words.title}${words.vendor}`]);
    expect(host.textContent).toContain('Add 2 vendors');
    expect(server.replace).toHaveBeenCalledOnce();
    for (const item of ['remap', 'discard']) expect(host.textContent).toContain(`more:${item}`);
  });

  it('says what was added and what waits when only some rows were left out', () => {
    // As the page reads it at any later time, without having seen the adding.
    show({ totalRows: 6, validRows: 5, committedRows: 4, invalidRows: 1 });
    expect(alerts()).toEqual([`4 rows were added, and 1 waits for you${words.vendorPart}`]);
    expect(host.textContent).toContain('Add 1 vendor');
    expect(host.textContent).not.toContain('Nothing is added yet.');
    // What went in is undone, never thrown away, and the columns stay as they were read.
    expect(host.textContent).toContain('more:undo');
    for (const absent of ['more:remap', 'more:discard']) {
      expect(host.textContent).not.toContain(absent);
    }
    expect(host.innerHTML).not.toContain('?step=columns');
    const tabs = [...host.innerHTML.matchAll(/\?rows=(\w+)/g)].map((m) => m[1]);
    expect(tabs).toEqual(['suggested', 'attention', 'valid', 'committed']);

    show({ kind: 'leads', totalRows: 2, committedRows: 1 });
    expect(alerts()).toEqual([`1 row was added, and 1 waits for you${words.customerPart}`]);
  });

  it('keeps the undo of the rows added once the details of the rest were cleared', () => {
    show({ committedRows: 1, purgedAt: later });
    expect(host.textContent).toContain('1 row was added, and it stays.');
    expect(host.textContent).not.toContain('Nothing was added');
    expect(host.textContent).toContain('more:undo');
    expect(host.textContent).not.toContain('Add 1 vendor');
  });

  it('says nothing of it when adding starts, nor when adding is refused', async () => {
    show();
    await add('Add 2 vendors', { ok: false, error: 'internal' });
    expect(document.body.textContent).toContain(en.errors.internal);
    expect(document.body.textContent).not.toContain('came onto your list');
    server.answer = { ok: true, data: { ...job, state: 'committing', updatedAt: later } };
    await press('Add 2 vendors');
    expect(server.replace).not.toHaveBeenCalled();
    show({ state: 'committing', updatedAt: later });
    expect(document.body.textContent).not.toContain('came onto your list');
  });
});
