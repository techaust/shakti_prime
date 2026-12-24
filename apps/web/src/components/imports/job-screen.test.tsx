import type { ImportJobDto, ImportReconciliationDto, ImportRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { JobScreen } from './job-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/imports', () => ({
  commitImportJob: vi.fn(),
  getImportJob: vi.fn(),
  listImportRows: vi.fn(),
  mapImportJob: vi.fn(),
  previewImportJob: vi.fn(),
  rollbackImportJob: vi.fn(),
}));

const ID = '01990000-0000-7000-8000-00000000d001';
const VENDOR = '01990000-0000-7000-8000-00000000d002';
const at = '2026-12-23T06:00:00.000Z';

const job: ImportJobDto = {
  id: ID,
  entityId: 1,
  kind: 'vendors',
  state: 'previewed',
  file: { id: ID, name: 'vendors.csv', size: 100, deletedAt: null },
  format: 'csv',
  templateId: null,
  columns: ['Vendor', 'GST No'],
  mapping: { columns: { vendorName: 'Vendor', gstin: 'GST No' }, defaults: {} },
  totalRows: 3,
  validRows: 2,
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
};

const reconciliation: ImportReconciliationDto = {
  jobId: ID,
  entityId: 1,
  kind: 'vendors',
  state: 'previewed',
  fileRows: 3,
  rowsIn: 3,
  created: 0,
  attached: 0,
  skipped: 0,
  refused: 1,
  waiting: 2,
  undone: 0,
  kept: 0,
  suggested: 2,
  refusedByReason: [],
};

const row = (over: Partial<ImportRowDto>): ImportRowDto => ({
  rowNo: 1,
  state: 'valid',
  raw: { Vendor: 'Balaji Pipes', 'GST No': '' },
  errors: [],
  dedupe: null,
  createdType: null,
  createdId: null,
  committedBatch: null,
  kept: false,
  ...over,
});

const rows = [
  row({ dedupe: { inFileRowNo: null, existing: [], vendors: [VENDOR, ID], sameNameRowNo: 2 } }),
  row({
    rowNo: 3,
    state: 'invalid',
    raw: { Vendor: '', 'GST No': '' },
    errors: [{ field: 'vendorName', code: 'required' }],
  }),
];

/** A sentence as the markup holds it. */
const html = (text: string) => text.replaceAll("'", '&#x27;');

function render(
  over: Partial<ImportJobDto> = {},
  props: { suggested?: number; to?: string; rows?: ImportRowDto[]; archived?: boolean } = {},
) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <JobScreen
        job={{ ...job, ...over }}
        company="Shakti Supreme"
        templates={[]}
        topRow={{}}
        pipelines={[]}
        sources={[]}
        initialRows={{
          rows: props.rows ?? rows,
          nextAfter: null,
          customers: {},
          vendors: {
            [VENDOR]: {
              id: VENDOR,
              name: 'BALAJI PIPES',
              gstin: null,
              city: 'Ajmer',
              archived: props.archived ?? false,
            },
          },
        }}
        initialView="all"
        batchSize={500}
        reconciliation={{ ...reconciliation, suggested: props.suggested ?? 2 }}
        seeAdded={props.to}
      />
    </NextIntlClientProvider>,
  );
}

const added = { state: 'committed', committedRows: 2 } as const;
const check = en.imports.check;

describe('the check step of a vendor list', () => {
  const page = render();

  it('says nothing has happened to a row before anything has (P28)', () => {
    expect(page).not.toContain(en.imports.reconcile.title);
    expect(page).not.toContain(en.imports.reconcile.lines.created);
    // A missing vendor name has no value to choose for every row.
    expect(page).toContain(`Vendor name: ${en.imports.fileErrors.required}`);
    expect(page).not.toContain('choose a value for every row');
  });

  it('shows the vendors and the row a vendor may already be, and leads to them (P45)', () => {
    expect(page).toContain('Same name as a vendor on your list: BALAJI PIPES, Ajmer.');
    expect(page).toContain(html(check.finding.vendorHidden));
    expect(page).toContain('Same name as row 2, and no GSTIN here.');
    expect(page).toContain('2 rows ready to add may already be on your list.');
    expect(page).toContain(`<option value="suggested">${check.views.suggested}</option>`);
    // The person decides: every ready row can still be added.
    expect(page).toContain('Add 2 vendors');
  });

  it('says that the vendor of the name was archived, and what the row does', () => {
    const page = render({}, { archived: true });
    expect(page).toContain('Same name as an archived vendor: BALAJI PIPES, Ajmer. This row adds a');
    expect(page).not.toContain('Same name as a vendor on your list');
  });

  it('says nothing of the list when no ready row may be on it', () => {
    const none = render({}, { suggested: 0 });
    expect(none).not.toContain('may already be on your list');
  });

  it('offers the rows to correct as a file, while their details are kept (P27)', () => {
    expect(page).toContain(check.correctRows);
    expect(render({ invalidRows: 0 })).not.toContain(check.correctRows);
    expect(render(added)).toContain(check.correctRows);
    expect(render({ ...added, purgedAt: at })).not.toContain(check.correctRows);
  });
});

describe('an opening stock file with rows to correct', () => {
  const stock = { kind: 'opening_stock', mapping: null } as const;

  it('says to correct every row before any is added, since the rest cannot follow', () => {
    const said = html(check.openingHelper);
    const page = render(stock);
    expect(page).toContain(said);
    expect(page).toContain(check.correctRows);
    expect(render({ ...stock, invalidRows: 0 })).not.toContain(said);
    expect(render()).not.toContain(said);
  });

  it('offers no rows to correct once its stock is added', () => {
    expect(render({ ...stock, ...added })).toContain(en.imports.reconcile.downloadCsv);
    expect(render({ ...stock, ...added })).not.toContain(check.correctRows);
  });
});

describe('the end of an import', () => {
  it('counts what happened to each row, and leads on to what it added (P29)', () => {
    const page = render(added, { to: '/procurement/vendors' });
    expect(page).toContain(en.imports.reconcile.title);
    expect(page).toContain('Vendors added or updated');
    expect(page).toContain('href="/procurement/vendors">See the vendors</a>');
  });

  it('leads nowhere for a person who may not open the screen, or after an undo', () => {
    expect(render(added)).not.toContain('See the vendors');
    expect(render({ state: 'rolled_back' }, { to: '/procurement/vendors' })).not.toContain(
      'See the vendors',
    );
  });

  it('says which rows an undo left because their record is in use', () => {
    const undone = { state: 'rolled_back', createdType: 'vendor_update' } as const;
    const page = render(
      { state: 'rolled_back', committedRows: 2 },
      { rows: [row({ ...undone, kept: true }), row({ ...undone, rowNo: 2 })] },
    );
    const { kept, rolled_back: takenBack } = check.rowState;
    expect(kept).toBe(en.imports.reconcile.lines.kept);
    // One row of each; the grid holds a row twice, for a wide screen and for a phone.
    expect(page.split(`${takenBack}<`)).toHaveLength(3);
    const counts = page.indexOf('import-rows-title');
    expect(page.slice(counts).split(kept)).toHaveLength(3);
    // An archived vendor is counted as taken back, an update left alone as kept.
    expect(page).toContain('is archived, so its records stay, and is counted as taken back');
    expect(page).toContain('except any changed or archived since, which are counted as kept');
  });

  it('names a sold product by its serial number, never by a customer name its file has none of', () => {
    const page = render({
      kind: 'installed_base',
      mapping: { columns: { serialNo: 'Vendor', phone: 'GST No' }, defaults: {} },
    });
    expect(page).toContain(check.columns.serial);
    expect(page).not.toContain(check.columns.name);
  });
});
