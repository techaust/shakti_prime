import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export const SUBSIDY_GATE_STATES = ['pending', 'submitted', 'approved', 'rejected'] as const;
export type SubsidyGateState = (typeof SUBSIDY_GATE_STATES)[number];
export type SubsidyGateEvent = 'create' | 'submit' | 'approve' | 'reject' | 'resubmit';

export interface SubsidyGateRecord {
  state: SubsidyGateState | null;
  /**
   * The mandatory requirement keys of the gate's stage with no document in the vault yet (J3's
   * `app.project_missing_documents()` for the stage).
   */
  missingDocuments: readonly string[];
  /** J4: the project's flow is at the gate's stage, so the gate can be submitted or decided. */
  atStage: boolean;
  /** J4: who submitted the gate last; null before its first submission. */
  submittedBy: string | null;
}

export interface SubsidyGateParams {
  reason?: string | null;
}

type G = Guard<SubsidyGateRecord, SubsidyGateParams>;

const documentsComplete: G = {
  description:
    "every mandatory document of the gate's stage is in the vault (a gate never closes with one missing)",
  check: (record) =>
    record.missingDocuments.length === 0
      ? undefined
      : {
          code: 'validation_failed',
          reason: 'documents_missing',
          details: { missing: record.missingDocuments },
        },
};

const atStage: G = {
  description: "the project is at the gate's stage",
  check: (record) =>
    record.atStage ? undefined : { code: 'conflict', reason: 'subsidy_gate_not_at_stage' },
};

const notSubmitter: G = {
  description: 'the approver is not the person who submitted the gate (four eyes)',
  check: (record, ctx) =>
    ctx.actor.kind === 'principal' && ctx.actor.principal.id === record.submittedBy
      ? { code: 'forbidden', reason: 'subsidy_gate_own_submission' }
      : undefined,
};

/**
 * One subsidy gate of a PM Surya Ghar application (BLUEPRINT §8.5 "a state machine with the
 * required documents for each gate", PRD PRJ-02 "a state machine per gate"), with the rejection
 * and resubmission loop.
 */
export const subsidyGateMachine = defineMachine<
  SubsidyGateState,
  SubsidyGateEvent,
  SubsidyGateRecord,
  SubsidyGateParams
>({
  name: 'subsidy_gate',
  title: 'Subsidy gate',
  summary:
    '`subsidy_gates.state`, one row per gated stage of a `subsidy_applications` row: portal registration, feasibility and net metering. Every move is kept in `subsidy_gate_events`.',
  sources: ['BLUEPRINT §8.5, §19 item 2', 'PRD PRJ-02, PRJ-03', 'DATABASE §6.6 `subsidy_gates`'],
  states: SUBSIDY_GATE_STATES,
  initial: 'pending',
  terminal: ['approved'],
  proposedStates: ['pending', 'submitted', 'approved', 'rejected'],
  stored: { table: 'subsidy_gates', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  stateNotes: {
    rejected:
      'Returned by the portal or DISCOM with `rejection_reason`; documents are collected again.',
  },
  transitions: [
    {
      from: 'new',
      event: 'create',
      to: 'pending',
      permission: 'projects.write',
      system: true,
      note: 'Created with the subsidy application, one per gate of the template.',
      proposed: true,
    },
    {
      from: ['pending'],
      event: 'submit',
      emits: 'projects.subsidy.gate_submitted',
      to: 'submitted',
      permission: 'projects.write',
      guard: allOf(atStage, documentsComplete),
      effects: [
        // J10 DISCOM packs: in use (`requestDiscomPack()`).
        {
          key: 'build_pack',
          description: 'asks the render worker for the DISCOM pack of the gate (J10)',
        },
      ],
      proposed: true,
    },
    {
      from: ['submitted'],
      event: 'approve',
      emits: 'projects.subsidy.gate_approved',
      to: 'approved',
      permission: 'projects.gate.approve',
      scope: 'entity',
      guard: allOf(atStage, notSubmitter, documentsComplete),
      effects: [
        {
          key: 'advance_project',
          description:
            "moves the project past the gated stage in the same change (the project's gated event)",
        },
      ],
      note: "Records the portal's or DISCOM's approval.",
      proposed: true,
    },
    {
      from: ['submitted'],
      event: 'reject',
      emits: 'projects.subsidy.gate_rejected',
      to: 'rejected',
      permission: 'projects.gate.approve',
      scope: 'entity',
      guard: allOf(atStage, reasonGiven('the rejection reason is recorded')),
      effects: [
        {
          key: 'request_documents',
          description: 'ask the customer for the missing or corrected documents on WhatsApp',
          proposed: true,
        },
      ],
      proposed: true,
    },
    {
      from: ['rejected'],
      event: 'resubmit',
      emits: 'projects.subsidy.gate_submitted',
      to: 'submitted',
      permission: 'projects.write',
      guard: allOf(atStage, documentsComplete),
      // J10 DISCOM packs: a returned gate goes again with corrected records, so a fresh pack.
      effects: [
        {
          key: 'build_pack',
          description: 'asks the render worker for a fresh DISCOM pack of the gate (J10)',
        },
      ],
      proposed: true,
    },
  ],
});
