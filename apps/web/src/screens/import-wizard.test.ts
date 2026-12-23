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
import {
  buildMapInput,
  canRollBack,
  commitProgress,
  draftForFile,
  failedBatchRange,
  fileProblem,
  fileSize,
  formatCount,
  guessColumns,
  IMPORT_FIELDS_BY_KIND,
  initialDraft,
  initialRowView,
  isStalled,
  LEAD_IMPORT_FIELDS,
  limitsInWords,
  mappingProblems,
  ROW_NAMING,
  ROW_VIEWS,
  rowFilterOf,
  rowFindings,
  rowProblemKey,
  rowValue,
  rowViews,
  shownRowState,
  STALL_AFTER_MS,
  stepOf,
  stepStatus,
  withColumn,
  withDefault,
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
  it('puts every job state at a step', () => {
    const steps = Object.fromEntries(ImportJobStateSchema.options.map((s) => [s, stepOf(s)]));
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

  it('changes one field of the form at a time, and clears it with an empty choice', () => {
    const start: MappingDraft = {
      columns: { contactName: 'A' },
      defaults: { siteType: 'rooftop' },
    };
    expect(withColumn(start, 'phone', 'B').columns).toEqual({ contactName: 'A', phone: 'B' });
    expect(withColumn(start, 'contactName', '').columns).toEqual({});
    expect(withDefault(start, 'siteType', 'borewell').defaults).toEqual({ siteType: 'borewell' });
    expect(withDefault(start, 'siteType', '').defaults).toEqual({});
    expect(start).toEqual({ columns: { contactName: 'A' }, defaults: { siteType: 'rooftop' } });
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

  it('sends a matching the contract accepts, with no empty entries', () => {
    const input = buildMapInput({ entityId: 1, jobId, draft, template: undefined, saveAs: ' ' });
    expect(input).toEqual({
      entityId: 1,
      jobId,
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
    const same = buildMapInput({ entityId: 1, jobId, draft, template, saveAs: '' });
    expect(same).toEqual({ entityId: 1, jobId, templateId: template.id });
    expect(MapImportJobInput.safeParse(same).success).toBe(true);
    const changed = buildMapInput({
      entityId: 1,
      jobId,
      draft: { ...draft, columns: { ...draft.columns, village: 'Village' } },
      template,
      saveAs: '',
    });
    expect(changed).toHaveProperty('mapping');
    expect(changed).not.toHaveProperty('templateId');
  });
});

describe('the rows of the check step', () => {
  it('maps each view to the rows query’s filter', () => {
    expect(rowFilterOf('attention')).toEqual({ state: 'invalid' });
    expect(rowFilterOf('all')).toEqual({});
    expect(rowFilterOf('skipped')).toEqual({ state: 'skipped' });
    expect(rowFilterOf('suggested')).toEqual({ suggested: true });
    for (const view of ROW_VIEWS) {
      const input = { entityId: 1, jobId, ...rowFilterOf(view) };
      expect(ListImportRowsInput.safeParse(input).success, view).toBe(true);
    }
  });

  it('offers the rows that may already be on the list only when there are some', () => {
    expect(rowViews(0)).toEqual(['attention', 'valid', 'skipped', 'committed', 'all']);
    expect(rowViews(2)).toEqual(ROW_VIEWS);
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

  it('opens on the rows worth looking at first', () => {
    const job = { invalidRows: 0, committedRows: 0 };
    expect(initialRowView({ ...job, state: 'previewed', invalidRows: 2 })).toBe('attention');
    expect(initialRowView({ ...job, state: 'previewed' })).toBe('all');
    // Some rows went in; the ones left out for a match are what waits.
    expect(initialRowView({ invalidRows: 2, committedRows: 4, state: 'previewed' })).toBe(
      'suggested',
    );
    expect(initialRowView({ ...job, state: 'failed' })).toBe('valid');
    expect(initialRowView({ ...job, state: 'committed' })).toBe('committed');
    expect(initialRowView({ ...job, state: 'rolled_back' })).toBe('all');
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

  it('allows an undo only after rows went in or adding stopped', () => {
    const allowed = (committedRows: number) =>
      ImportJobStateSchema.options.filter((state) => canRollBack({ state, committedRows }));
    expect(allowed(0)).toEqual(['committed', 'failed']);
    expect(allowed(4)).toEqual(['previewed', 'committed', 'failed']);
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
