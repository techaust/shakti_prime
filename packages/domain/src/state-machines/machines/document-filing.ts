import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export const DOCUMENT_FILING_STATES = [
  'pending',
  'scanning',
  'masked',
  'ready',
  'rejected',
] as const;
export type DocumentFilingState = (typeof DOCUMENT_FILING_STATES)[number];
export type DocumentFilingEvent = 'receive' | 'scan' | 'mask' | 'file' | 'reject';

export interface DocumentFilingRecord {
  state: DocumentFilingState | null;
  /** The malware scan result: true clean, false infected, null not finished. */
  scanClean: boolean | null;
  /**
   * Whether the chat's number belonged to the project's customer when the file came in (J7); a
   * person may still file a file from another number, the platform never does.
   */
  senderIsCustomer: boolean;
  /** The customer the file is being filed against: the masked copy's. */
  targetAccountId: string | null;
  /** The project's customer, whose request the file answers. */
  projectAccountId: string | null;
  /**
   * The classifier was not sure enough, the company's trial is on, or the kind is not one the
   * request asked for, so a person must decide the filing.
   */
  needsReview: boolean;
}

export interface DocumentFilingParams {
  reason?: string | null;
}

type G = Guard<DocumentFilingRecord, DocumentFilingParams>;

const clean: G = {
  description: 'the malware scan finished clean',
  check: (record) =>
    record.scanClean === true ? undefined : { code: 'conflict', reason: 'file_not_clean' },
};

const sameCustomer: G = {
  description:
    "the file is filed against the project's own customer, never another (WA-02, SECURITY §11 item 7)",
  check: (record) =>
    record.targetAccountId !== null && record.targetAccountId === record.projectAccountId
      ? undefined
      : { code: 'forbidden', reason: 'file_customer_mismatch' },
};

const customerSent: G = {
  description:
    "the platform files only a file from a number of the project's customer; another number's waits for a person",
  check: (record, { actor }) =>
    actor.kind === 'system' && !record.senderIsCustomer
      ? { code: 'forbidden', reason: 'document_sender_not_customer' }
      : undefined,
};

const confidentOrPerson: G = {
  description:
    'the platform files only a sure classification outside the trial; anything else waits for a person',
  check: (record, { actor }) =>
    actor.kind === 'system' && record.needsReview
      ? { code: 'conflict', reason: 'file_needs_review' }
      : undefined,
};

/**
 * WhatsApp document filing (BLUEPRINT §8.6, PRD WA-02, docs/03-roadmap-appendix/phase4.md §7.5): a
 * photo or PDF a customer sends on a chat with an open document request is taken in, its scan
 * recorded, its masked copy kept as the customer's document (Aadhaar numbers never stored;
 * CLAUDE.md "Identity documents"), classified on the masked copy alone, and filed by the platform
 * or by a person, or rejected by a person.
 */
export const documentFilingMachine = defineMachine<
  DocumentFilingState,
  DocumentFilingEvent,
  DocumentFilingRecord,
  DocumentFilingParams
>({
  name: 'document_filing',
  title: 'WhatsApp document filing',
  summary:
    '`document_intakes.state` (J7). The masking step runs before storage of the kept copy and before any classifier sees the file.',
  sources: ['BLUEPRINT §7.5, §8.6, §19 item 2', 'PRD WA-02', 'DATABASE §6.10 `files`'],
  states: DOCUMENT_FILING_STATES,
  initial: 'pending',
  terminal: ['ready', 'rejected'],
  stored: {
    table: 'document_intakes',
    stateColumn: 'state',
    changedAtColumn: 'state_changed_at',
  },
  stateNotes: {
    masked: 'Masked copy kept; only the last four Aadhaar digits survive.',
    ready: 'Classified and filed against a requirement in the vault.',
  },
  transitions: [
    {
      from: 'new',
      event: 'receive',
      to: 'pending',
      permission: 'documents.write',
      system: true,
      note: 'The platform takes in a WhatsApp file that passed its checks on a chat whose customer has an open request (`documents.intake.receive`).',
    },
    {
      from: ['pending'],
      event: 'scan',
      to: 'scanning',
      permission: null,
      system: true,
      note: "The file checks' malware scan recorded (`documents.intake.scan`).",
    },
    {
      from: ['scanning'],
      event: 'mask',
      to: 'masked',
      permission: null,
      system: true,
      guard: clean,
      note: 'The masked copy kept as a customer document of the project\'s customer (`documents.intake.mask`).',
      effects: [
        {
          key: 'ocr_mask',
          description: 'OCR masking: keep the masked copy and the last four digits only',
        },
      ],
    },
    {
      from: ['masked'],
      event: 'file',
      to: 'ready',
      permission: 'documents.write',
      system: true,
      guard: allOf(sameCustomer, customerSent, confidentOrPerson),
      note: 'The platform above the threshold (`documents.intake.classify`), or a person from the queue (`documents.intake.file`).',
      effects: [
        { key: 'attach', description: 'attach to the matching requirement in the vault' },
        { key: 'recheck_gates', description: 're-evaluate the completeness gates' },
      ],
    },
    {
      from: ['pending', 'scanning', 'masked'],
      event: 'reject',
      to: 'rejected',
      permission: 'documents.write',
      system: true,
      guard: reasonGiven('a reason is given (infected, unreadable, wrong customer)'),
      proposed: true,
    },
  ],
});
