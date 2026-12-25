import type {
  ImplementedImportKind,
  ImportJobDto,
  ImportJobState,
  ImportKind,
  PermissionKey,
  Scope,
} from '@shakti/contracts';

// What every step of an import needs, the choosing of its file among them: where it opens, whom it
// is for, its four steps and the limits of its file. The matching and the rows are in
// `import-wizard.ts`, which the page of a new import does not load.

/** Where a job opens: its own page, which shows the step it waits at. */
export function jobHref(job: Pick<ImportJobDto, 'entityId' | 'id'>) {
  return `/imports/${String(job.entityId)}/${job.id}` as const;
}

/**
 * The kinds whose rows join a list every company shares, so nobody is asked for a company: the
 * vendors, the catalogue and the PIN codes. The import itself still belongs to one.
 */
const SHARED_KINDS: readonly ImportKind[] = ['vendors', 'items', 'pin_codes'];

/** Whether a person may change an import, or why not: other rights, or every company at the top. */
export type MayChange = 'yes' | 'choose_all' | 'no';

/**
 * What the person may do with an import of this kind. `allowed` are the kinds they may bring in
 * with the companies at the top (`listImportKinds()`); the shared lists need all of them chosen.
 */
export function mayChange(
  kind: ImplementedImportKind,
  allowed: readonly ImplementedImportKind[],
  can: (key: PermissionKey, scope: Scope) => boolean,
): MayChange {
  if (allowed.includes(kind)) return 'yes';
  const withAll =
    (kind === 'pin_codes' && can('imports.write', 'all')) ||
    (kind === 'items' && can('catalogue.write', 'entity'));
  return withAll ? 'choose_all' : 'no';
}

/** Whether an import of this kind fills one list for every company. */
export function isForEveryCompany(kind: ImportKind): boolean {
  return SHARED_KINDS.includes(kind);
}

/** The four steps of an import, as the step list names them. */
export const IMPORT_STEPS = ['upload', 'map', 'check', 'add'] as const;
export type ImportStep = (typeof IMPORT_STEPS)[number];

/** The states with a place among the steps: an import thrown away has none, and its page shows none. */
export type ImportStepState = Exclude<ImportJobState, 'discarded'>;

/** The step a job in this state is waiting at; a finished job stays on the last step. */
export function stepOf(state: ImportStepState): ImportStep {
  switch (state) {
    case 'uploaded':
      return 'map';
    case 'mapped':
    case 'previewed':
      return 'check';
    default:
      return 'add';
  }
}

/** Whether a step is behind the job, is where it waits, or is still to come. */
export function stepStatus(step: ImportStep, state: ImportStepState): 'done' | 'current' | 'next' {
  const finished = state === 'committed' || state === 'rolled_back';
  const at = IMPORT_STEPS.indexOf(stepOf(state));
  const index = IMPORT_STEPS.indexOf(step);
  if (index < at || (finished && index === at)) return 'done';
  return index === at ? 'current' : 'next';
}

/** The limits of one file, as the upload form states them and checks them first. */
export interface UploadLimits {
  maxFileBytes: number;
  maxRows: number;
}

const ACCEPTED = /\.(csv|xlsx)$/i;

/**
 * A file the upload would refuse anyway, found before its bytes are sent: empty, too big, or not
 * a CSV or .xlsx file by its name. The answer is an `errors.*` key; the server checks again.
 */
export function fileProblem(
  file: { name: string; size: number },
  limits: UploadLimits,
): 'import_file_empty' | 'import_file_too_large' | 'import_file_type' | undefined {
  if (file.size === 0) return 'import_file_empty';
  if (file.size > limits.maxFileBytes) return 'import_file_too_large';
  if (!ACCEPTED.test(file.name)) return 'import_file_type';
  return undefined;
}

/** The limits in the words the upload form uses: whole megabytes and rows grouped the Indian way. */
export function limitsInWords(limits: UploadLimits): { megabytes: number; rows: string } {
  return {
    megabytes: Math.floor(limits.maxFileBytes / (1024 * 1024)),
    rows: new Intl.NumberFormat('en-IN').format(limits.maxRows),
  };
}

/** A file's size in words: kilobytes below one megabyte, else megabytes to one place. */
export function fileSize(bytes: number): { unit: 'kb' | 'mb'; value: string } {
  if (bytes < 1024 * 1024)
    return { unit: 'kb', value: String(Math.max(1, Math.ceil(bytes / 1024))) };
  return { unit: 'mb', value: (bytes / (1024 * 1024)).toFixed(1) };
}

/** The types an import file is uploaded as: a CSV file or an Excel workbook. */
export const IMPORT_CONTENT_TYPES = [
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

/**
 * The type an import file is uploaded as, known by its name: a computer with Excel calls a CSV
 * file `application/vnd.ms-excel`, and some browsers give a file no type at all. Anything else
 * keeps the browser's guess, which the uploader then refuses.
 */
export function importContentType(file: { name: string; type: string }): string {
  if (/\.csv$/i.test(file.name)) return IMPORT_CONTENT_TYPES[0];
  if (/\.xlsx$/i.test(file.name)) return IMPORT_CONTENT_TYPES[1];
  return file.type;
}
