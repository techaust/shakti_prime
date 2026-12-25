import {
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_LIMITS,
  ImportJobStateSchema,
  LeadImportFieldSchema,
  ListImportRowsInput,
  MapImportJobInput,
  newId,
  type ImportTemplateDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { formatCount } from './format';
import { fileProblem, fileSize, limitsInWords, mayChange, stepOf, stepStatus } from './import-file';
import {
  buildMapInput,
  commitProgress,
  draftForFile,
  failedBatchRange,
  guessColumns,
  IMPORT_FIELDS_BY_KIND,
  initialDraft,
  draftChanges,
  fieldOfColumn,
  fittingTemplate,
  followedDraft,
  importStanding,
  isStalled,
  LEAD_IMPORT_FIELDS,
  mappingProblems,
  ROW_NAMING,
  ROW_VIEWS,
  rowFilterOf,
  rowFindings,
  rowProblemKey,
  rowValue,
  rowParts,
  shownRowState,
  STALL_AFTER_MS,
  withDefault,
  withField,
  type MappingDraft,
} from './import-wizard';

const limits = { maxFileBytes: IMPORT_LIMITS.maxFileBytes, maxRows: IMPORT_LIMITS.maxRows };
const jobId = newId();

describe('the field list', () => {
  it('offers every lead field the contract can fill, once', () => {
    expect([...LEAD_IMPORT_FIELDS].sort()).toEqual([...LeadImportFieldSchema.options].sort());
  });
});

describe('stepOf and stepStatus', () => {
  it('puts every job state at a step, but that of an import thrown away, which shows none', () => {
    const steps = Object.fromEntries(
      ImportJobStateSchema.options.filter((s) => s !== 'discarded').map((s) => [s, stepOf(s)]),
    );
    expect(steps).toEqual({
      uploaded: 'map',
      mapped: 'check',
      previewed: 'check',
      committing: 'add',
      committed: 'add',
      rolled_back: 'add',
      failed: 'add',
    });
  });

  it('marks the steps behind the job done and the rest still to come', () => {
    expect(stepStatus('upload', 'uploaded')).toBe('done');
    expect(stepStatus('map', 'uploaded')).toBe('current');
    expect(stepStatus('check', 'uploaded')).toBe('next');
    expect(stepStatus('check', 'previewed')).toBe('current');
    expect(stepStatus('add', 'committing')).toBe('current');
    expect(stepStatus('add', 'failed')).toBe('current');
    expect(stepStatus('add', 'committed')).toBe('done');
  });
});

describe('the matching form', () => {
  it('reads an items sheet, but never takes a Serial or Serial number column as serial tracking', () => {
    expect(
      guessColumns(['Serial', 'Item code', 'Item name', 'HSN', 'UOM', 'Serial number'], 'items'),
    ).toEqual({ sku: 'Item code', itemName: 'Item name', hsn: 'HSN', unit: 'UOM' });
    expect(guessColumns(['Serialised'], 'items')).toEqual({ isSerialTracked: 'Serialised' });
  });

  it('guesses columns from common headings, each column once', () => {
    expect(guessColumns(['Customer Name', 'Mobile No.', 'Village', 'PIN code', 'Notes'])).toEqual({
      contactName: 'Customer Name',
      phone: 'Mobile No.',
      village: 'Village',
      pin: 'PIN code',
    });
    expect(guessColumns(['Name', 'Name 2'])).toEqual({ contactName: 'Name' });
  });

  it('matches only a code-like heading to the referral code, never a column of names', () => {
    for (const heading of ['Referral code', 'Partner code', 'Ref code']) {
      expect(guessColumns([heading])).toEqual({ referralCode: heading });
    }
    expect(guessColumns(['Referred by', 'Referral'])).toEqual({});
  });

  it('starts from the job’s saved matching when it has one', () => {
    const mapping = {
      columns: { contactName: 'A', phone: 'B' },
      defaults: { pipelineKey: 'farmer_pumps' },
    };
    expect(initialDraft({ mapping, columns: ['A', 'B'] })).toEqual({
      columns: { contactName: 'A', phone: 'B' },
      defaults: { pipelineKey: 'farmer_pumps' },
    });
    expect(initialDraft({ mapping: null, columns: ['Name', 'Phone'] })).toEqual({
      columns: { contactName: 'Name', phone: 'Phone' },
      defaults: {},
    });
  });

  it('sends a column to one field at a time, and takes a field from the column that had it', () => {
    const start: MappingDraft = {
      columns: { contactName: 'A', village: 'B' },
      defaults: { siteType: 'rooftop' },
    };
    expect(withField(start, 'C', 'phone').columns).toEqual({
      contactName: 'A',
      village: 'B',
      phone: 'C',
    });
    expect(withField(start, 'A', 'phone').columns).toEqual({ village: 'B', phone: 'A' });
    expect(withField(start, 'B', 'contactName').columns).toEqual({ contactName: 'B' });
    expect(withField(start, 'A', '').columns).toEqual({ village: 'B' });
    expect(fieldOfColumn(start, 'B')).toBe('village');
    expect(fieldOfColumn(start, 'C')).toBeUndefined();
    expect(withDefault(start, 'siteType', 'borewell').defaults).toEqual({ siteType: 'borewell' });
    expect(withDefault(start, 'siteType', '').defaults).toEqual({});
    expect(start.columns).toEqual({ contactName: 'A', village: 'B' });
  });

  it('counts what was changed by columns and by values for every row', () => {
    const start: MappingDraft = { columns: { contactName: 'A', village: 'B' }, defaults: {} };
    const columns = ['A', 'B', 'C'];
    expect(draftChanges(start, start, columns)).toBe(0);
    expect(draftChanges(start, withField(start, 'C', 'village'), columns)).toBe(2);
    expect(draftChanges(start, withDefault(start, 'siteType', 'rooftop'), columns)).toBe(1);
  });

  it('matches a file as the last saved one of its shape, and by no other', () => {
    const saved = (name: string, columns: Record<string, string>, day: string) =>
      ({
        id: newId(),
        entityId: 1,
        kind: 'vendors',
        name,
        mapping: { columns, defaults: {} },
        updatedAt: `2026-12-${day}T06:00:00.000Z`,
      }) satisfies ImportTemplateDto;
    const old = saved('Old', { vendorName: 'Party' }, '01');
    const newer = saved('Newer', { vendorName: 'Party', city: 'Town' }, '02');
    const other = saved('Other', { vendorName: 'Party', pan: 'PAN' }, '03');
    expect(fittingTemplate([old, newer, other], ['Party', 'Town', 'Fax'])?.name).toBe('Newer');
    expect(fittingTemplate([newer, other], ['Party'])).toBeUndefined();
    expect(fittingTemplate([], ['Party'])).toBeUndefined();
  });

  it('applies a saved layout, leaving unmatched a column this file lacks', () => {
    const mapping = {
      columns: { contactName: 'Name', phone: 'Mobile', village: 'Gaon' },
      defaults: { pipelineKey: 'farmer_pumps' },
    };
    expect(draftForFile(mapping, ['Name', 'Mobile'])).toEqual({
      columns: { contactName: 'Name', phone: 'Mobile' },
      defaults: { pipelineKey: 'farmer_pumps' },
    });
  });

  it('finds what the contract would refuse', () => {
    expect(mappingProblems({ columns: {}, defaults: {} })).toEqual({
      contactName: 'columnRequired',
      phone: 'columnRequired',
      pipelineKey: 'pipelineRequired',
    });
    expect(
      mappingProblems({
        columns: { contactName: 'A', phone: 'A' },
        defaults: { pipelineKey: 'farmer_pumps' },
      }),
    ).toEqual({ contactName: 'columnRepeated', phone: 'columnRepeated' });
    expect(
      mappingProblems({
        columns: { contactName: 'A', phone: 'B', pipelineKey: 'C' },
        defaults: {},
      }),
    ).toEqual({});
  });

  const draft: MappingDraft = {
    columns: { contactName: 'Name', phone: 'Mobile', village: '' },
    defaults: { pipelineKey: 'farmer_pumps', accountType: '' },
  };

  const seen = { mapping: null };

  it('sends a matching the contract accepts, with no empty entries', () => {
    const input = buildMapInput({
      entityId: 1,
      jobId,
      draft,
      template: undefined,
      saveAs: ' ',
      seen,
    });
    expect(input).toEqual({
      entityId: 1,
      jobId,
      seen,
      mapping: {
        columns: { contactName: 'Name', phone: 'Mobile' },
        defaults: { pipelineKey: 'farmer_pumps' },
      },
    });
    expect(MapImportJobInput.safeParse(input).success).toBe(true);
  });

  it('saves the matching under a new name when one is given', () => {
    const input = buildMapInput({
      entityId: 1,
      jobId,
      draft,
      template: undefined,
      saveAs: ' Fair leads ',
      seen,
    });
    expect(input).toMatchObject({ saveAsTemplate: { name: 'Fair leads' } });
    expect(MapImportJobInput.safeParse(input).success).toBe(true);
  });

  it('sends a saved layout by its id only when it is used as it stands', () => {
    const template: ImportTemplateDto = {
      id: newId(),
      entityId: 1,
      kind: 'leads',
      name: 'Fair leads',
      mapping: {
        columns: { contactName: 'Name', phone: 'Mobile' },
        defaults: { pipelineKey: 'farmer_pumps' },
      },
      updatedAt: new Date().toISOString(),
    };
    const same = buildMapInput({ entityId: 1, jobId, draft, template, saveAs: '', seen });
    expect(same).toEqual({ entityId: 1, jobId, seen, templateId: template.id });
    expect(MapImportJobInput.safeParse(same).success).toBe(true);
    const changed = buildMapInput({
      entityId: 1,
      jobId,
      draft: { ...draft, columns: { ...draft.columns, village: 'Village' } },
      template,
      saveAs: '',
      seen,
    });
    expect(changed).toHaveProperty('mapping');
    expect(changed).not.toHaveProperty('templateId');
  });
});

describe('followedDraft', () => {
  const columns = ['Name', 'Mobile', 'Phone', 'Village'];
  const before = { columns: { contactName: 'Name', phone: 'Mobile' }, defaults: {} };
  const theirs = {
    columns: { contactName: 'Name', phone: 'Phone', village: 'Village' },
    defaults: { pipelineKey: 'pumps', siteType: 'borewell' as const },
  };

  it('is a colleague’s matching where nothing was changed here', () => {
    expect(followedDraft(before, before, theirs, columns)).toEqual(theirs);
  });

  it('keeps what was changed here, and gives a column no second place', () => {
    const mine = {
      columns: { contactName: 'Name', phone: 'Mobile', accountName: 'Village' },
      defaults: { pipelineKey: 'solar' },
    };
    expect(followedDraft(mine, before, theirs, columns)).toEqual({
      columns: { contactName: 'Name', phone: 'Phone', accountName: 'Village' },
      defaults: { pipelineKey: 'solar', siteType: 'borewell' },
    });
    // A column taken out here stays out.
    const less = { columns: { phone: 'Mobile' }, defaults: {} };
    expect(followedDraft(less, before, theirs, columns).columns).toEqual({
      phone: 'Phone',
      village: 'Village',
    });
  });
});

describe('the rows of the check step', () => {
  it('maps each view to the rows query’s filter', () => {
    expect(rowFilterOf('attention')).toEqual({ state: 'invalid' });
    expect(rowFilterOf('taken_back')).toEqual({ state: 'rolled_back' });
    expect(rowFilterOf('skipped')).toEqual({ state: 'skipped' });
    expect(rowFilterOf('suggested')).toEqual({ suggested: true });
    for (const view of ROW_VIEWS) {
      const input = { entityId: 1, jobId, ...rowFilterOf(view) };
      expect(ListImportRowsInput.safeParse(input).success, view).toBe(true);
    }
  });

  describe('the parts of a file', () => {
    const job = {
      state: 'previewed',
      totalRows: 10,
      invalidRows: 3,
      skippedRows: 1,
      committedRows: 0,
    } as const;
    const none = { created: 0, attached: 0, undone: 0, kept: 0, suggested: 0 };
    const said = (parts: ReturnType<typeof rowParts>) =>
      parts.map((part) => `${part.view} ${String(part.count)}`);

    it('puts what needs a person first until the rows are added', () => {
      expect(said(rowParts(job, { ...none, suggested: 2 }))).toEqual([
        'attention 3',
        'suggested 2',
        'valid 6',
        'skipped 1',
      ]);
    });

    it('puts the rows left out for a match first where the others went in', () => {
      const part = { ...job, invalidRows: 3, committedRows: 4 };
      expect(said(rowParts(part, { ...none, created: 3, attached: 1, suggested: 2 }))).toEqual([
        'suggested 2',
        'attention 3',
        'valid 2',
        'committed 4',
        'skipped 1',
      ]);
    });

    it('shows the ready rows even when there are none, and no other empty part', () => {
      expect(said(rowParts({ ...job, invalidRows: 10, skippedRows: 0 }, none))).toEqual([
        'attention 10',
        'valid 0',
      ]);
      expect(said(rowParts({ ...job, invalidRows: 0, skippedRows: 0 }, none))).toEqual([
        'valid 10',
      ]);
    });

    it('puts what was added first after, and adds up to the rows of the file', () => {
      const after = { ...none, created: 4, attached: 2 };
      expect(said(rowParts({ ...job, state: 'committed' }, after))).toEqual([
        'committed 6',
        'attention 3',
        'skipped 1',
      ]);
      expect(
        said(rowParts({ ...job, state: 'rolled_back' }, { ...none, undone: 5, attached: 1 })),
      ).toEqual(['taken_back 6', 'attention 3', 'skipped 1']);
    });

    it('opens where adding stopped on the rows that did not go in', () => {
      expect(
        said(rowParts({ ...job, state: 'failed', invalidRows: 0 }, { ...none, created: 4 })),
      ).toEqual(['valid 5', 'committed 4', 'skipped 1']);
    });
  });

  it('says in the list what each import waits for or what came of it', () => {
    const job = {
      state: 'previewed',
      validRows: 4,
      invalidRows: 3,
      skippedRows: 1,
      committedRows: 0,
      purgedAt: null,
    } as const;
    const standing = (over: Partial<Parameters<typeof importStanding>[0]>) => {
      const { key, count, leftOut } = importStanding({ ...job, ...over });
      return [key, count, leftOut];
    };
    expect(standing({})).toEqual(['toCorrect', 3, 4]);
    expect(standing({ invalidRows: 0 })).toEqual(['ready', 4, 1]);
    expect(standing({ invalidRows: 0, validRows: 0 })[0]).toBe('nothingReady');
    // Some rows went in, and the others wait to be looked at.
    expect(standing({ committedRows: 3 })).toEqual(['partly', 3, 1]);
    expect(standing({ state: 'uploaded' })[0]).toBe('uploaded');
    expect(standing({ state: 'uploaded', purgedAt: '2026-12-01T06:00:00.000Z' })[0]).toBe('left');
    expect(standing({ state: 'committed', committedRows: 4 })).toEqual(['committed', 4, 4]);
    // What an ended import says does not change when its rows are cleared.
    expect(
      standing({ state: 'committed', committedRows: 4, purgedAt: '2026-12-01T06:00:00.000Z' })[0],
    ).toBe('committed');
    expect(standing({ state: 'failed' })[0]).toBe('failed');
  });

  it('reads a row as added after an undo that leaves its change as it is', () => {
    const undone = { state: 'rolled_back', createdType: null, kept: false } as const;
    expect(shownRowState(undone, 'items')).toBe('committed');
    expect(shownRowState(undone, 'pin_codes')).toBe('committed');
    expect(shownRowState({ ...undone, createdType: 'account_link' }, 'accounts')).toBe('committed');
    expect(shownRowState({ ...undone, createdType: 'item' }, 'items')).toBe('rolled_back');
    expect(shownRowState({ ...undone, createdType: 'vendor_update' }, 'vendors')).toBe(
      'rolled_back',
    );
    expect(shownRowState({ state: 'valid', createdType: null, kept: false }, 'items')).toBe(
      'valid',
    );
  });

  it('reads a row an undo left because it is in use as kept', () => {
    const kept = { state: 'rolled_back', kept: true } as const;
    expect(shownRowState({ ...kept, createdType: 'item' }, 'items')).toBe('kept');
    expect(shownRowState({ ...kept, createdType: 'vendor_update' }, 'vendors')).toBe('kept');
  });

  it('names every kind of row by two fields its file can hold', () => {
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      const { first, second } = ROW_NAMING[kind];
      expect(IMPORT_FIELDS_BY_KIND[kind], kind).toEqual(expect.arrayContaining([first, second]));
    }
  });

  it('offers a value for every row only where the matching step has one (P28)', () => {
    expect(rowProblemKey('leads', 'accountType', 'required')).toBe('rowErrors.required');
    expect(rowProblemKey('leads', 'accountType', 'invalid')).toBe('rowErrors.invalid');
    expect(rowProblemKey('vendors', 'vendorName', 'required')).toBe('fileErrors.required');
    expect(rowProblemKey('leads', 'contactName', 'required')).toBe('fileErrors.required');
    expect(rowProblemKey('vendors', 'gstin', 'invalid')).toBe('fileErrors.invalid');
    expect(rowProblemKey('items', 'isDcr', 'invalid')).toBe('fileErrors.yesNo');
    expect(rowProblemKey('leads', 'row', 'required')).toBe('fileErrors.required');
    expect(rowProblemKey('vendors', 'gstin', 'vendor_archived')).toBe('rowErrors.vendor_archived');
  });

  it('says who a row may already be only while it can still be decided', () => {
    const vendors = [newId()];
    const dedupe = { inFileRowNo: null, existing: [], vendors, sameNameRowNo: 2 };
    expect(rowFindings({ state: 'valid', errors: [], dedupe }, {})).toHaveLength(2);
    expect(rowFindings({ state: 'committed', errors: [], dedupe }, {})).toEqual([]);
    expect(rowFindings({ state: 'rolled_back', errors: [], dedupe }, {})).toEqual([]);
  });

  it('names the vendors and the other row a vendor may already be (P45)', () => {
    const seen = {
      id: newId(),
      name: 'Balaji Pipes',
      gstin: null,
      city: 'Ajmer',
      archived: false,
    };
    const hidden = newId();
    expect(
      rowFindings(
        {
          state: 'valid',
          errors: [],
          dedupe: { inFileRowNo: null, existing: [], vendors: [seen.id, hidden], sameNameRowNo: 4 },
        },
        {},
        { [seen.id]: seen },
      ),
    ).toEqual([
      { kind: 'vendor', vendor: seen },
      { kind: 'vendor', vendor: undefined },
      { kind: 'sameNameRow', rowNo: 4 },
    ]);
  });

  it('names the vendor a row changes by its GSTIN, and one entered since the file came', () => {
    const known = { id: newId(), name: 'Balaji Pipes', gstin: '08AAAAA0000A1Z5', city: null };
    const vendors = { [known.id]: { ...known, archived: false } };
    const row = (over: object, errors: [] | [{ field: 'city'; code: 'required' }] = []) =>
      rowFindings(
        {
          state: 'valid',
          errors,
          dedupe: { inFileRowNo: null, existing: [], updates: known.id, ...over },
        },
        {},
        vendors,
      );
    const vendor = vendors[known.id];
    expect(row({})).toEqual([{ kind: 'updates', vendor, since: false }]);
    expect(row({ enteredSince: true })).toEqual([{ kind: 'updates', vendor, since: true }]);
    // A row that is wrong changes nothing.
    expect(row({}, [{ field: 'city', code: 'required' }])).toHaveLength(1);
  });

  it('lists what is wrong, then who the row may already be', () => {
    const accountId = newId();
    const unseen = newId();
    const findings = rowFindings(
      {
        state: 'valid',
        errors: [{ field: 'phone', code: 'phone_invalid' }],
        dedupe: {
          inFileRowNo: 2,
          existing: [
            { accountId, contactId: newId(), matchedBy: 'phone' },
            { accountId, contactId: newId(), matchedBy: 'name_village' },
            { accountId: unseen, contactId: newId(), matchedBy: 'name_village' },
          ],
        },
      },
      { [accountId]: 'Shree Farm' },
    );
    expect(findings).toEqual([
      { kind: 'error', field: 'phone', code: 'phone_invalid' },
      { kind: 'sameAsRow', rowNo: 2 },
      { kind: 'customer', name: 'Shree Farm', matchedBy: 'phone' },
      { kind: 'customer', name: undefined, matchedBy: 'name_village' },
    ]);
    expect(rowFindings({ state: 'valid', errors: [], dedupe: null }, {})).toEqual([]);
  });

  it('names the customer a row is added to once, and what became of a repeated row’s site', () => {
    const linked = newId();
    const other = newId();
    expect(
      rowFindings(
        {
          state: 'valid',
          errors: [],
          dedupe: {
            inFileRowNo: null,
            linkedTo: linked,
            existing: [
              { accountId: linked, contactId: newId(), matchedBy: 'phone' },
              { accountId: other, contactId: newId(), matchedBy: 'name_village' },
            ],
          },
        },
        { [linked]: 'Known Farm', [other]: 'Other Farm' },
      ),
    ).toEqual([
      { kind: 'linked', name: 'Known Farm' },
      { kind: 'customer', name: 'Other Farm', matchedBy: 'name_village' },
    ]);
    expect(
      rowFindings(
        { state: 'valid', errors: [], dedupe: { inFileRowNo: 3, existing: [], site: 'added' } },
        {},
      ),
    ).toEqual([{ kind: 'sameAsRow', rowNo: 3, site: 'added' }]);
  });

  it('says a linked row and its repeats leave the customer’s sites as they are', () => {
    const linked = newId();
    expect(
      rowFindings(
        {
          state: 'valid',
          errors: [],
          dedupe: {
            inFileRowNo: null,
            linkedTo: linked,
            site: 'kept',
            existing: [{ accountId: linked, contactId: newId(), matchedBy: 'phone' }],
          },
        },
        { [linked]: 'Known Farm' },
      ),
    ).toEqual([{ kind: 'linked', name: 'Known Farm', site: 'kept' }]);
    expect(
      rowFindings(
        { state: 'valid', errors: [], dedupe: { inFileRowNo: 2, existing: [], site: 'kept' } },
        {},
      ),
    ).toEqual([{ kind: 'sameAsRow', rowNo: 2, site: 'kept' }]);
  });

  it('reads a field through the job’s matching', () => {
    const mapping = { columns: { contactName: 'Name' }, defaults: {} };
    expect(rowValue({ raw: { Name: ' Gopal ' } }, mapping, 'contactName')).toBe('Gopal');
    expect(rowValue({ raw: { Name: 'Gopal' } }, mapping, 'phone')).toBe('');
    expect(rowValue({ raw: {} }, null, 'contactName')).toBe('');
  });
});

describe('adding the rows', () => {
  it('counts progress against the rows ready to add', () => {
    expect(commitProgress({ validRows: 1200, committedRows: 500 })).toEqual({
      done: 500,
      total: 1200,
      percent: 41,
    });
    expect(commitProgress({ validRows: 0, committedRows: 0 }).percent).toBe(100);
  });

  it('offers to carry on only after a long wait with no progress', () => {
    expect(isStalled(0, STALL_AFTER_MS)).toBe(false);
    expect(isStalled(0, STALL_AFTER_MS + 1)).toBe(true);
  });

  it('names the rows of the batch that failed', () => {
    expect(failedBatchRange(1, 500)).toEqual({ from: 1, to: 500 });
    expect(failedBatchRange(3, 500)).toEqual({ from: 1001, to: 1500 });
  });
});

describe('the upload form', () => {
  it('refuses what the upload would refuse, before sending it', () => {
    expect(fileProblem({ name: 'leads.csv', size: 0 }, limits)).toBe('import_file_empty');
    expect(fileProblem({ name: 'leads.xlsx', size: limits.maxFileBytes + 1 }, limits)).toBe(
      'import_file_too_large',
    );
    expect(fileProblem({ name: 'leads.xls', size: 10 }, limits)).toBe('import_file_type');
    expect(fileProblem({ name: 'LEADS.XLSX', size: 10 }, limits)).toBeUndefined();
    expect(fileProblem({ name: 'leads.csv', size: limits.maxFileBytes }, limits)).toBeUndefined();
  });

  it('states the limits in words', () => {
    expect(limitsInWords(limits)).toEqual({ megabytes: 10, rows: '50,000' });
    expect(formatCount(150000)).toBe('1,50,000');
  });

  it('writes a file size people read', () => {
    expect(fileSize(10)).toEqual({ unit: 'kb', value: '1' });
    expect(fileSize(2048)).toEqual({ unit: 'kb', value: '2' });
    expect(fileSize(3.5 * 1024 * 1024)).toEqual({ unit: 'mb', value: '3.5' });
  });
});

describe('who may change an import', () => {
  const nobody = () => false;
  const everything = () => true;

  it('is who may bring in its kind', () => {
    expect(mayChange('vendors', ['leads', 'vendors'], nobody)).toBe('yes');
    expect(mayChange('vendors', ['leads'], everything)).toBe('no');
  });

  it('asks for every company on the lists they share, of who would then be allowed', () => {
    expect(mayChange('items', ['leads'], (key) => key === 'catalogue.write')).toBe('choose_all');
    expect(mayChange('items', ['leads'], nobody)).toBe('no');
    expect(
      mayChange('pin_codes', [], (key, scope) => key === 'imports.write' && scope === 'all'),
    ).toBe('choose_all');
    expect(mayChange('pin_codes', [], (_, scope) => scope !== 'all')).toBe('no');
  });
});
