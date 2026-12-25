// @vitest-environment jsdom
import type { ImportJobDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

// Adding answers with the job at its check again when a customer or vendor a row may be came since
// the rows were checked (`imports.job.commit`): the screen says so, over the rows as read again.

const server = vi.hoisted((): { answer: unknown; progress: unknown } => ({
  answer: undefined,
  progress: undefined,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/imports', () => ({
  commitImportJob: () => Promise.resolve(server.answer),
  getImportJob: () => Promise.resolve(server.progress),
  listImportRows: vi.fn(),
  mapImportJob: vi.fn(),
  previewImportJob: vi.fn(),
  rollbackImportJob: vi.fn(),
}));

const { JobScreen } = await import('./job-screen');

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

/** The page as the server renders it for the job. */
function show(over: Partial<ImportJobDto> = {}): void {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <JobScreen
          job={{ ...job, ...over }}
          company="Shakti Supreme"
          templates={[]}
          topRow={{}}
          pipelines={[]}
          sources={[]}
          initialRows={{ rows: [], nextAfter: null, customers: {}, vendors: {} }}
          initialView="all"
          batchSize={500}
        />
      </NextIntlClientProvider>,
    );
  });
}

async function add(answer: unknown): Promise<void> {
  server.answer = answer;
  const button = [...host.querySelectorAll('button')].find((b) =>
    b.textContent.startsWith('Add 2'),
  );
  await act(async () => {
    button?.click();
    await Promise.resolve();
  });
}
const buttons = () => [...host.querySelectorAll('button')].map((b) => b.textContent);
const alerts = () => [...host.querySelectorAll('[role="alert"]')].map((a) => a.textContent);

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
    await add({ ok: true, data: { ...job, updatedAt: later } });
    show({ updatedAt: later });
    expect(alerts()).toEqual([
      'A vendor who may be in this file came onto your list after the rows were checked. Nothing was added. Look at the rows again before you add them.',
    ]);
    expect(host.textContent).toContain('Add 2 vendors');
  });

  it('says it of customers for a file of customers or leads', async () => {
    for (const kind of ['accounts', 'leads'] as const) {
      show({ kind });
      await add({ ok: true, data: { ...job, kind, updatedAt: later } });
      expect(alerts().join()).toMatch(/^A customer who may be in this file came onto your list/);
    }
  });

  it('says it as well when every row was left out while adding went on', async () => {
    vi.useFakeTimers();
    show({ state: 'committing' });
    server.progress = { ok: true, data: { ...job, updatedAt: later } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    vi.useRealTimers();
    show({ updatedAt: later });
    expect(alerts().join()).toMatch(/Nothing was added\. Look at the rows again/);
    expect(buttons()).toEqual(expect.arrayContaining(['Change the columns', 'Add 2 vendors']));
  });

  it('says what was added and what waits when only some rows were left out', () => {
    // As the page reads it at any later time, without having seen the adding.
    show({ totalRows: 6, validRows: 5, committedRows: 4, invalidRows: 1 });
    expect(alerts()).toEqual([
      '4 rows were added. The rest may be vendors who came onto your list in the meantime, so they were not added. Look at them before you add them.',
    ]);
    expect(buttons()).toEqual(expect.arrayContaining(['Undo this import', 'Add 1 vendor']));
    expect(buttons()).not.toContain('Change the columns');
    const counts = [...host.querySelectorAll('dl > div')].map((tile) => tile.textContent);
    expect(counts).toEqual(expect.arrayContaining(['Ready to add1', 'Added4']));

    show({ kind: 'leads', totalRows: 2, committedRows: 1 });
    expect(alerts().join()).toMatch(/^1 row was added\. The rest may be customers who came/);
  });

  it('keeps the undo of the rows added once the details of the rest were cleared', () => {
    show({ committedRows: 1, purgedAt: later });
    expect(buttons()).toContain('Undo this import');
    expect(buttons()).not.toContain('Add 1 vendor');
    expect(host.textContent).not.toContain(en.imports.privacy.purgedTitle);
  });

  it('says nothing of it when adding starts, nor when adding is refused', async () => {
    show();
    await add({ ok: false, error: 'internal' });
    expect(alerts()).toEqual([en.errors.internal]);
    await add({ ok: true, data: { ...job, state: 'committing', updatedAt: later } });
    show({ state: 'committing', updatedAt: later });
    expect(host.textContent).not.toContain('came onto your list');
  });
});
