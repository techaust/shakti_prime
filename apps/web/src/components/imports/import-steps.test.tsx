import type { ImportJobDto, ImportReconciliationDto, ImportRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { rowParts, screenKind } from '../../screens/import-wizard';
import { CheckStep, WaitingStep } from './check-step';
import { AddedStep, DiscardedStep, LeftStep, StoppedStep, TakenBackStep } from './end-step';
import type { JobMoreItem } from './job-more';
import { MatchStep } from './match-step';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/imports/1/x',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../actions/imports', () => ({
  commitImportJob: vi.fn(),
  getImportJob: vi.fn(),
  listImportRows: vi.fn(),
  mapImportJob: vi.fn(),
  previewImportJob: vi.fn(),
}));
// The menu draws its lines when it opens; here they are drawn at once, by their names.
vi.mock('./job-more', () => ({
  UndoQuestion: () => null,
  JobMore: ({ items }: { items: readonly JobMoreItem[] }) => (
    <menu>
      {items.map((item) => {
        const id = typeof item === 'string' ? item : item.id;
        return <li key={id}>{`more:${id}`}</li>;
      })}
    </menu>
  ),
}));

/** What the check finds in a row whose box is empty: a finding of a row, not an error of a press. */
const EMPTY_BOX = 'required';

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
  columns: ['Vendor', 'GST No', 'Fax'],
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

const counts: ImportReconciliationDto = {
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
  refusedByReason: [{ reason: EMPTY_BOX, rows: 1 }],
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

const ready = [
  row({ dedupe: { inFileRowNo: null, existing: [], vendors: [VENDOR, ID], sameNameRowNo: 2 } }),
];
const wrong = [
  row({
    rowNo: 3,
    state: 'invalid',
    raw: { Vendor: '', 'GST No': '' },
    errors: [{ field: 'vendorName', code: 'required' }],
  }),
];

/** A sentence as the markup holds it. */
const html = (text: string) => text.replaceAll("'", '&#x27;');
const draw = (page: ReactElement) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {page}
    </NextIntlClientProvider>,
  );

function plain(over: Partial<ImportJobDto> = {}) {
  const one = { ...job, ...over };
  return { job: one, kind: screenKind(one.kind), company: 'Shakti Supreme', may: 'yes' as const };
}

function step(
  over: Partial<ImportJobDto> = {},
  rows: ImportRowDto[] = wrong,
  namesake: { archived?: boolean } = {},
) {
  return {
    ...plain(over),
    rows: {
      rows,
      nextAfter: null,
      customers: {},
      vendors: {
        [VENDOR]: {
          id: VENDOR,
          name: 'BALAJI PIPES',
          gstin: null,
          city: 'Ajmer',
          archived: false,
          ...namesake,
        },
      },
    },
  };
}
const check = en.imports.check;
const done = en.imports.done;

describe('the matching', () => {
  const match = (
    over: Partial<ImportJobDto>,
    rest: Partial<Parameters<typeof MatchStep>[0]> = {},
  ) => {
    return draw(
      <MatchStep
        {...plain({ state: 'uploaded', mapping: null, ...over })}
        templates={[]}
        firstRow={{ Vendor: 'Gupta Electric Stores', Fax: '' }}
        pastHeadings={0}
        pipelines={[]}
        sources={[]}
        {...rest}
      />,
    );
  };

  it('has a row for every column of the file, and names the one that goes nowhere', () => {
    const page = match({});
    for (const column of job.columns) expect(page).toContain(`Where “${column}” goes`);
    expect(page).toContain('Gupta Electric Stores');
    expect(page).toContain(en.imports.map.allMatched);
    expect(page).toContain('One column of your file, Fax, has no place yet.');
    expect(page).toContain(en.imports.map.unmatched);
  });

  it('says how many rows have more parts than the headings, before the rows are checked', () => {
    expect(match({})).not.toContain('more parts than the headings');
    const page = match({ columns: [...job.columns, 'No heading 1'] }, { pastHeadings: 1200 });
    expect(page).toContain('1,200 rows have more parts than the headings');
    expect(page).toContain(en.imports.map.pastHeadingsNote);
    expect(match({}, { pastHeadings: 1 })).toContain('One row has more parts than the headings');
    // What stands there is no column of the file: nothing asks where it goes.
    expect(page).not.toContain('No heading 1');
    expect(page).toContain('One column of your file, Fax, has no place yet.');
  });

  it('says which column must still be matched', () => {
    expect(match({ columns: ['Fax'] })).toContain('Still to match: Vendor name.');
    // A lead's line of business may be chosen for every row, and is asked for all the same.
    expect(match({ kind: 'leads', columns: ['Name', 'Phone'] })).toContain(
      'Still to match: Line of business.',
    );
  });

  it('shows a column of identity numbers as left out, with no choice beside it', () => {
    const page = match({ leftOutColumns: ['Aadhaar no.'] });
    expect(page).toContain('Aadhaar no.');
    expect(page).toContain(en.imports.map.identity);
    expect(page).not.toContain('Where “Aadhaar no.” goes');
  });

  it('starts from an earlier file of the same shape, and then offers no name to save', () => {
    const mapping = { columns: { vendorName: 'Fax', gstin: 'GST No' }, defaults: {} };
    const page = match(
      {},
      {
        templates: [
          { id: ID, entityId: 1, kind: 'vendors', name: 'Monthly', mapping, updatedAt: at },
        ],
      },
    );
    expect(page).toContain('One column of your file, Vendor, has no place yet.');
    expect(page).not.toContain(en.imports.map.sameNextTime);
    expect(match({})).toContain(en.imports.map.sameNextTime);
  });
});

describe('the check', () => {
  const page = draw(<CheckStep {...step()} reconciliation={counts} view="attention" />);

  it('says nothing is added yet, and counts what will be (P28)', () => {
    expect(page).toContain('Nothing is added yet.');
    expect(page).toContain('Add 2 vendors');
    expect(page).not.toContain(done.figures.created + '<');
    // A missing vendor name has no value to choose for every row.
    expect(page).toContain(`Vendor name: ${en.imports.fileErrors.required}`);
    expect(page).not.toContain('choose a value for every row');
  });

  it('has a tab for each part that holds rows, at an address of its own', () => {
    const tabs = [...page.matchAll(/\?rows=(\w+)/g)].map((m) => m[1]);
    expect(tabs).toEqual(rowParts(job, counts).map((part) => part.view));
    expect(tabs).toEqual(['attention', 'suggested', 'valid']);
  });

  it('shows the vendors and the row a vendor may already be (P45)', () => {
    const listed = draw(
      <CheckStep {...step({}, ready)} reconciliation={counts} view="suggested" />,
    );
    expect(listed).toContain('Same name as a vendor on your list: BALAJI PIPES, Ajmer.');
    expect(listed).toContain(html(check.finding.vendorHidden));
    expect(listed).toContain('Same name as row 2, and no GSTIN here.');
  });

  it('says that the vendor of the name was archived, and what the row does', () => {
    const listed = draw(
      <CheckStep
        {...step({}, ready, { archived: true })}
        reconciliation={counts}
        view="suggested"
      />,
    );
    expect(listed).toContain('Same name as an archived vendor: BALAJI PIPES, Ajmer.');
    expect(listed).not.toContain('Same name as a vendor on your list');
  });

  it('offers the rows to correct as a file, and throwing the import away (P27, P32)', () => {
    expect(page).toContain(check.correctRows);
    for (const item of ['remap', 'correct', 'discard']) expect(page).toContain(`more:${item}`);
    const clean = draw(
      <CheckStep
        {...step({ invalidRows: 0, totalRows: 2 }, ready)}
        reconciliation={{ ...counts, refused: 0, rowsIn: 2, fileRows: 2 }}
        view="valid"
      />,
    );
    expect(clean).not.toContain(check.correctRows);
    expect(clean).not.toContain('more:correct');
  });

  it('shows who may only look the rows, with the reason and nothing to press', () => {
    for (const may of ['no', 'choose_all'] as const) {
      const looked = draw(
        <CheckStep {...step()} may={may} reconciliation={counts} view="attention" />,
      );
      expect(looked).toContain(en.imports.waits[may].title);
      expect(looked).toContain('href="/imports"');
      expect(looked).not.toContain('Add 2 vendors');
      expect(looked).not.toContain('?step=columns');
      const waiting = draw(<WaitingStep {...plain({ state: 'uploaded' })} may={may} />);
      expect(waiting).toContain(en.imports.waits[may].detail);
      expect(waiting).not.toContain(en.imports.more);
    }
    expect(page).not.toContain(en.imports.waits.no.title);
  });

  it('adds nothing where no row is ready, and leads to the file again', () => {
    const nothing = draw(
      <CheckStep
        {...step({ validRows: 0, invalidRows: 3 })}
        reconciliation={{ ...counts, waiting: 0, refused: 3, suggested: 0 }}
        view="attention"
      />,
    );
    expect(nothing).toContain(check.none);
    expect(nothing).not.toContain('Add 0');
    expect(nothing).toContain('href="/imports/new?kind=vendors"');
  });

  it('says of opening stock to correct every row before any is added', () => {
    const stock = draw(
      <CheckStep
        {...step({ kind: 'opening_stock', mapping: null })}
        reconciliation={counts}
        view="attention"
      />,
    );
    expect(stock).toContain(html(check.notes.attentionOpening));
    expect(page).not.toContain(html(check.notes.attentionOpening));
  });
});

describe('the end of an import', () => {
  const added = { state: 'committed', committedRows: 2 } as const;
  const after = { ...counts, state: 'committed' as const, waiting: 0, created: 2, suggested: 0 };
  const end = (
    over: Partial<ImportJobDto> = {},
    result: Partial<ImportReconciliationDto> = {},
    seeAdded?: '/procurement/vendors',
  ) =>
    draw(
      <AddedStep
        {...step({ ...added, ...over }, ready)}
        reconciliation={{ ...after, ...result }}
        view="committed"
        seeAdded={seeAdded}
      />,
    );

  it('says what was added and why the rest stayed out, and leads on to it (P29)', () => {
    const page = end({}, {}, '/procurement/vendors');
    expect(page).toContain('2 vendors are added');
    expect(page).toContain('href="/procurement/vendors">Open the vendors</a>');
    expect(page).toContain(done.whyLeft);
    expect(page).toContain(en.imports.reconcile.reasons.required);
    for (const item of ['correct', 'counts', 'undo']) expect(page).toContain(`more:${item}`);
  });

  it('counts apart what was on the list already', () => {
    const page = end({}, { created: 1, attached: 1 });
    expect(page).toContain('2 vendors are added or updated');
    expect(page).toContain(done.figures.attached);
  });

  it('says so when every row found its place', () => {
    const page = end({ totalRows: 2, invalidRows: 0 }, { refused: 0, refusedByReason: [] });
    expect(page).toContain(done.whole);
    expect(page).not.toContain(done.whyLeft);
  });

  it('leads nowhere for a person who may not open the list', () => {
    expect(end()).not.toContain('Open the vendors');
  });

  it('keeps its counts, but offers no row, once the rows are cleared', () => {
    const page = end({ purgedAt: at });
    expect(page).toContain('2 vendors are added');
    expect(page).not.toContain('more:correct');
    expect(page).not.toContain(done.rows);
  });

  it('offers no rows to correct of an opening stock, which a company takes once', () => {
    expect(end({ kind: 'opening_stock', mapping: null })).not.toContain('more:correct');
  });

  it('names a sold product by its serial number, never by a customer name', () => {
    const page = end({
      kind: 'installed_base',
      mapping: { columns: { serialNo: 'Vendor', phone: 'GST No' }, defaults: {} },
    });
    expect(page).toContain(check.columns.serial);
    expect(page).not.toContain(check.columns.name);
  });

  it('says of a row whose change an undo leaves that it stays', () => {
    const page = draw(
      <TakenBackStep
        {...step({ kind: 'items', state: 'rolled_back', committedRows: 2 }, [
          row({ state: 'rolled_back' }),
          row({ rowNo: 2, state: 'rolled_back', createdType: 'item', createdId: ID }),
        ])}
        reconciliation={{ ...after, undone: 1, attached: 1, created: 0 }}
        view="taken_back"
      />,
    );
    // Once in the table and once in the cards of a phone.
    expect(page.split(check.stays)).toHaveLength(3);
    expect(page).not.toContain('more:undo');
  });

  it('counts and names the rows an undo left because their record is in use', () => {
    const undone = (kept: number) =>
      draw(
        <TakenBackStep
          {...step({ state: 'rolled_back', committedRows: 2 }, [
            row({ state: 'rolled_back', createdType: 'vendor', createdId: ID }),
            row({
              rowNo: 2,
              state: 'rolled_back',
              createdType: 'vendor_update',
              createdId: VENDOR,
              kept: kept > 0,
            }),
          ])}
          reconciliation={{ ...after, undone: 2 - kept, kept, created: 0 }}
          view="taken_back"
        />,
      );
    const page = undone(1);
    expect(page).toContain(done.figures.keptNote);
    // One row, in the table and in the cards of a phone; both rows stand under the one tab.
    expect(page.split(check.kept)).toHaveLength(3);
    expect(page).toMatch(/Taken back.{0,80}2/);
    const none = undone(0);
    for (const absent of [done.figures.keptNote, check.kept]) expect(none).not.toContain(absent);
  });

  it('names the rows adding stopped at, and offers the undo', () => {
    const page = draw(
      <StoppedStep
        {...step({ state: 'failed', failedBatch: 2, validRows: 900, committedRows: 500 })}
        reconciliation={{ ...after, created: 500 }}
        view="valid"
        batchSize={500}
      />,
    );
    expect(page).toContain('500 of 900 rows were added.');
    expect(page).toContain('501 to 1,000');
    expect(page).toContain(done.rollback);
  });

  it('says of an import thrown away that nothing was added, with no step, count or undo', () => {
    const page = draw(<DiscardedStep {...plain({ state: 'discarded', purgedAt: at })} />);
    expect(page).toContain(done.discardedTitle);
    expect(page).toContain(done.discardedIntro);
    for (const absent of [en.imports.steps.label, done.whyLeft, 'more:']) {
      expect(page).not.toContain(absent);
    }
  });

  it('starts again an import left too long, and lets it be thrown away', () => {
    const page = draw(<LeftStep {...plain({ state: 'mapped', purgedAt: at })} />);
    expect(page).toContain(en.imports.privacy.purgedTitle);
    expect(page).toContain('href="/imports/new?kind=vendors"');
    expect(page).toContain('more:discard');
  });
});
