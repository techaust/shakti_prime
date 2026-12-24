import { ImportJobStateSchema, type ImportJobState } from '@shakti/contracts';
import { defineMachine } from '../define-machine';

export type ImportJobEvent =
  | 'create'
  | 'map'
  | 'preview'
  | 'commit'
  | 'add_batch'
  | 'hold_back'
  | 'finish'
  | 'stop'
  | 'roll_back'
  | 'discard';

export interface ImportJobRecord {
  state: ImportJobState | null;
}

/** What a kind asks beside `imports.write`, as the commands check it. */
const KIND_RIGHTS =
  'The kind’s own rights are checked too: every company in scope for the PIN code master, `catalogue.write` and every company for items, `procurement.po.write` for vendors, `finance.cost.read` and `inventory.stock.adjust` for opening stock, `inventory.warranty.write` for the installed base.';

/**
 * Import job (docs/03-roadmap-appendix/backend-weeks-3-5.md §8, docs/runs/phase7/vs-buying.md):
 * `uploaded` → `mapped` → `previewed` → `committing` → `committed` or `failed` → `rolled_back`, and
 * `discarded` from any state before the first row is added. `imports.job.discard` fires its event
 * here; the other commands check the same moves in `imports/job-state.ts`, and
 * `imports/job-state.test.ts` fails when the two differ.
 */
export const importJobMachine = defineMachine<
  ImportJobState,
  ImportJobEvent,
  ImportJobRecord,
  Record<string, never>
>({
  name: 'import_job',
  title: 'Import',
  summary:
    '`import_jobs.state`. One uploaded file of one kind, read into `import_rows`, matched, checked and added to the lists.',
  sources: [
    'docs/03-roadmap-appendix/backend-weeks-3-5.md §8',
    'docs/03-roadmap-appendix/phase1.md §6.3',
    'docs/runs/phase7/vs-buying.md',
  ],
  states: ImportJobStateSchema.options,
  initial: 'uploaded',
  terminal: ['rolled_back', 'discarded'],
  stored: { table: 'import_jobs', stateColumn: 'state' },
  stateNotes: {
    uploaded: 'The file is read and its rows are stored; its columns wait to be matched.',
    mapped: 'The columns are matched; the rows wait to be checked.',
    previewed:
      'Every row is checked. Nothing is added yet, or the rows that went in are, and the others wait to be looked at.',
    committing: 'The worker adds the rows, a batch at a time.',
    committed: 'Every row that could be added is added.',
    failed: 'Adding stopped at a batch; the rows of the earlier batches stay.',
    rolled_back: 'What the import added was taken back.',
    discarded:
      'Thrown away before anything was added: what the rows said is cleared, and the file is deleted with the next hourly import purge.',
  },
  transitions: [
    {
      from: 'new',
      event: 'create',
      to: 'uploaded',
      permission: 'imports.write',
      scope: 'entity',
      note: `Only the person’s own upload starts a job. ${KIND_RIGHTS}`,
    },
    {
      from: ['uploaded', 'mapped', 'previewed'],
      event: 'map',
      to: 'mapped',
      permission: 'imports.write',
      scope: 'entity',
    },
    {
      from: ['mapped', 'previewed'],
      event: 'preview',
      to: 'previewed',
      permission: 'imports.write',
      scope: 'entity',
    },
    {
      from: ['previewed'],
      event: 'commit',
      to: 'committing',
      permission: 'imports.write',
      scope: 'entity',
      note: 'At least one row is ready, and no other import of the same content is adding its rows or has added them in the company.',
    },
    {
      from: ['committing'],
      event: 'add_batch',
      to: 'committing',
      permission: 'imports.write',
      scope: 'entity',
      note: 'The import worker, as the person who started adding.',
    },
    {
      from: ['committing'],
      event: 'hold_back',
      to: 'previewed',
      permission: 'imports.write',
      scope: 'entity',
      note: 'No ready row is left but those held back, because a customer or vendor they may be came onto the list after the check. The rows that went in stay.',
    },
    {
      from: ['committing'],
      event: 'finish',
      to: 'committed',
      permission: 'imports.write',
      scope: 'entity',
      emits: 'imports.job.committed',
      note: 'The last batch: no row is left to add.',
    },
    {
      from: ['committing'],
      event: 'stop',
      to: 'failed',
      permission: 'imports.write',
      scope: 'entity',
      emits: 'imports.job.failed',
      note: 'A row the batch cannot add, or the worker’s last retry (`imports.job.fail`).',
    },
    {
      from: ['committed', 'failed'],
      event: 'roll_back',
      to: 'rolled_back',
      permission: 'imports.write',
      scope: 'entity',
      emits: 'imports.job.rolled_back',
    },
    {
      from: ['previewed'],
      event: 'roll_back',
      to: 'rolled_back',
      permission: 'imports.write',
      scope: 'entity',
      emits: 'imports.job.rolled_back',
      note: 'Only once some rows went in and others were held back.',
    },
    {
      from: ['uploaded', 'mapped', 'previewed'],
      event: 'discard',
      to: 'discarded',
      permission: 'imports.write',
      scope: 'entity',
      emits: 'imports.job.discarded',
      effects: [
        {
          key: 'clear_rows',
          description:
            'what every row said and what it was read as are cleared in the same transaction (`app.discard_import_job()`), as the import purge clears them later, and the job is marked purged',
        },
        {
          key: 'delete_file',
          description:
            'the uploaded file’s bytes are deleted by the next hourly import purge, which lists the files of ended jobs',
        },
      ],
      note: 'Refused once a row was added: what an import added is taken back by undoing it.',
    },
  ],
});
