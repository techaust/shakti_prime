// @vitest-environment jsdom
import type { ImportJobDto, ImportReconciliationDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CheckStep } from './check-step';
import { MatchStep } from './match-step';
import { SentBackMemory } from './sent-back';

// Matching the columns and adding the rows each send what the step showed. When a colleague
// matched or checked the file again meanwhile, the step says what is another now.

const server = vi.hoisted(() => ({
  mapImportJob: vi.fn(),
  previewImportJob: vi.fn(),
  commitImportJob: vi.fn(),
  getImportJob: vi.fn(),
  leadFormOptions: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: server.refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/imports/1/x',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../actions/crm', () => ({ leadFormOptions: server.leadFormOptions }));
vi.mock('../../actions/imports', () => ({ ...server, listImportRows: vi.fn() }));
vi.mock('./job-more', () => ({ JobMore: () => null }));

const ID = '01990000-0000-7000-8000-00000000d001';
const at = '2026-12-23T06:00:00.000Z';
const vendorColumns = (columns: Record<string, string>) => ({ columns, defaults: {} });
const job = {
  id: ID,
  entityId: 1,
  kind: 'vendors',
  state: 'previewed',
  file: { id: ID, name: 'vendors.csv', size: 100, deletedAt: null },
  format: 'csv',
  templateId: null,
  columns: ['Vendor', 'Party', 'GST No', 'Town'],
  mapping: vendorColumns({ vendorName: 'Vendor' }),
  totalRows: 5,
  validRows: 4,
  invalidRows: 1,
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
} as unknown as ImportJobDto;
const props = { job, kind: 'vendors' as const, company: 'Shakti Supreme', may: 'yes' as const };
const refusal = (changed: string[], now: object) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: { changed, by: { kind: 'person', name: 'Bina Rao' }, at, now },
});

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  // jsdom scrolls nothing.
  Element.prototype.scrollIntoView = () => undefined;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  // jsdom lays nothing out, and the table and its cards for a phone both stand.
  server.leadFormOptions.mockResolvedValue({ ok: true, data: { pipelines: [], sources: [] } });
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  for (const mock of Object.values(server)) mock.mockReset();
  vi.unstubAllGlobals();
});

function show(step: ReactElement): void {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <SentBackMemory>{step}</SentBackMemory>
      </NextIntlClientProvider>,
    );
  });
}
const settled = (is: () => void) =>
  vi.waitFor(async () => {
    await act(() => Promise.resolve());
    is();
  });
const notice = () => document.querySelector('[role="group"][aria-labelledby$="-title"]');
async function press(name: string): Promise<void> {
  await act(async () => {
    const all = [...document.querySelectorAll('button')].filter((b) => b.textContent === name);
    expect(all.length, name).toBeGreaterThan(0);
    all.at(-1)?.click();
    await Promise.resolve();
  });
}
const goesInto = (column: string) =>
  document.querySelector<HTMLSelectElement>(`select[aria-label="Where “${column}” goes"]`);
function choose(column: string, field: string): void {
  const select = goesInto(column);
  act(() => {
    if (select === null) return;
    select.value = field;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
const sent = (action: 'mapImportJob' | 'commitImportJob') =>
  server[action].mock.calls.at(-1)?.[0] as Record<string, unknown>;

describe('matching the columns', () => {
  const step = (over: Partial<ImportJobDto> = {}) => (
    <MatchStep
      {...props}
      job={{ ...job, ...over }}
      templates={[]}
      firstRow={{}}
      pipelines={[]}
      sources={[]}
    />
  );

  it('tells a matching a colleague saved, and carries on with it and with what was chosen here', async () => {
    show(step());
    choose('GST No', 'gstin');
    const theirs = vendorColumns({ vendorName: 'Party', city: 'Town' });
    server.mapImportJob.mockResolvedValueOnce(refusal(['mapping'], { mapping: theirs }));
    await press(en.imports.map.submit);
    expect(sent('mapImportJob').seen).toEqual({ mapping: job.mapping });
    await settled(() => {
      expect(document.activeElement).toBe(notice());
    });
    const told = notice()?.textContent ?? '';
    for (const word of [
      'Bina Rao',
      'Vendor name',
      'From “Vendor”',
      'From “Party”',
      'From “Town”',
    ]) {
      expect(told).toContain(word);
    }
    expect(goesInto('Party')?.value).toBe('vendorName');
    expect(goesInto('Vendor')?.value).toBe('');
    expect(goesInto('GST No')?.value).toBe('gstin');

    const mine = vendorColumns({ vendorName: 'Party', city: 'Town', gstin: 'GST No' });
    server.mapImportJob.mockResolvedValue({ ok: true, data: { ...job, mapping: mine } });
    server.previewImportJob.mockResolvedValueOnce({ ok: false, error: 'internal' });
    await press(en.imports.map.submit);
    expect(sent('mapImportJob')).toMatchObject({ mapping: mine, seen: { mapping: theirs } });
    // Checking the rows failed: the next press is of the matching this one saved.
    server.previewImportJob.mockResolvedValueOnce({ ok: true, data: job });
    await press(en.imports.map.submit);
    expect(sent('mapImportJob').seen).toEqual({ mapping: mine });
  });

  it('of an import nobody had matched yet, tells what is not as the page had guessed', async () => {
    show(step({ mapping: null }));
    expect(goesInto('Vendor')?.value).toBe('vendorName');
    const theirs = vendorColumns({ vendorName: 'Vendor', gstin: 'GST No', city: 'Party' });
    server.mapImportJob.mockResolvedValueOnce(refusal(['mapping'], { mapping: theirs }));
    await press(en.imports.map.submit);
    expect(sent('mapImportJob').seen).toEqual({ mapping: null });
    await settled(() => {
      expect(notice()?.textContent).toContain('From “Party”');
    });
    expect(notice()?.textContent).not.toContain('Vendor name');
  });

  it('goes on where a colleague matched the columns just as this form does', async () => {
    show(step({ mapping: null }));
    choose('GST No', 'gstin');
    const mine = vendorColumns({ vendorName: 'Vendor', city: 'Town', gstin: 'GST No' });
    server.mapImportJob
      .mockResolvedValueOnce(refusal(['mapping'], { mapping: mine }))
      .mockResolvedValueOnce({ ok: true, data: { ...job, mapping: mine } });
    server.previewImportJob.mockResolvedValueOnce({ ok: true, data: job });
    await press(en.imports.map.submit);
    await settled(() => {
      expect(server.previewImportJob).toHaveBeenCalledTimes(1);
    });
    expect(server.mapImportJob.mock.calls.map(([input]) => input as object)).toMatchObject([
      { mapping: mine, seen: { mapping: null } },
      { mapping: mine, seen: { mapping: mine } },
    ]);
    expect(notice()).toBeNull();
  });
});

describe('adding the rows', () => {
  const check = (key: string) => (
    <CheckStep
      key={key}
      {...props}
      reconciliation={
        {
          suggested: 0,
          rowsIn: 5,
          created: 0,
          skipped: 0,
          refused: 1,
          waiting: 4,
          undone: 0,
          kept: 0,
          attached: 0,
          refusedByReason: [],
        } as unknown as ImportReconciliationDto
      }
      view="valid"
      rows={{ rows: [], nextAfter: null, customers: {}, vendors: {} }}
    />
  );

  it('tells rows a colleague checked again, and asks about those there are now', async () => {
    show(check('opened'));
    await press('Add 4 vendors');
    await settled(() => {
      expect(document.body.textContent).toContain(en.imports.addQuestion.keep);
    });
    const theirs = vendorColumns({ vendorName: 'Party' });
    server.commitImportJob.mockResolvedValueOnce(
      refusal(['readyRows', 'mapping', 'suggested'], {
        readyRows: 2,
        mapping: theirs,
        suggested: 1,
      }),
    );
    server.getImportJob.mockResolvedValue({
      ok: true,
      data: { ...job, mapping: theirs, validRows: 2, invalidRows: 3 },
    });
    await press('Add 4 vendors');
    expect(sent('commitImportJob').seen).toEqual({
      readyRows: 4,
      mapping: job.mapping,
      suggested: 0,
    });
    await settled(() => {
      const told = notice()?.textContent ?? '';
      for (const word of ['Bina Rao', en.imports.addQuestion.ready, 'From “Party”']) {
        expect(told).toContain(word);
      }
      expect(document.body.textContent).toContain('Add 2 vendors?');
      expect(document.body.textContent).toContain('3 other rows stay out');
      expect(document.body.textContent).toContain('1 of the 2 may already be on your list');
    });
    server.commitImportJob.mockResolvedValueOnce({
      ok: true,
      data: { ...job, state: 'committing' },
    });
    await press('Add 2 vendors');
    expect(sent('commitImportJob').seen).toEqual({
      readyRows: 2,
      mapping: theirs,
      suggested: 1,
    });
  });

  it('tells rows found to be on the list, matched and counted as before', async () => {
    show(check('opened'));
    await press('Add 4 vendors');
    server.commitImportJob.mockResolvedValueOnce(
      refusal(['suggested'], { readyRows: 4, mapping: job.mapping, suggested: 3 }),
    );
    server.getImportJob.mockResolvedValue({ ok: true, data: job });
    await press('Add 4 vendors');
    await settled(() => {
      const told = notice()?.textContent ?? '';
      expect(told).toContain(en.imports.addQuestion.maybe);
      expect(told).not.toContain(en.imports.addQuestion.ready);
      expect(document.body.textContent).toContain('3 of the 4 may already be on your list');
    });
  });

  it('left after a refusal, reads the page again and gives it the keyboard', async () => {
    show(check('opened'));
    await press('Add 4 vendors');
    await press(en.imports.addQuestion.keep);
    expect(server.refresh).not.toHaveBeenCalled();

    await press('Add 4 vendors');
    server.commitImportJob.mockResolvedValueOnce({ ok: false, error: 'import_job_state' });
    await press('Add 4 vendors');
    await press(en.imports.addQuestion.keep);
    expect(server.refresh).toHaveBeenCalledTimes(1);
    show(check('read again'));
    expect(document.activeElement?.textContent).toBe('Add 4 vendors');
  });
});
