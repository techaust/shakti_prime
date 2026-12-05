import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export const PROJECT_SURYA_GHAR_STATES = [
  'survey',
  'load_enhancement',
  'portal_registration',
  'feasibility',
  'agreement',
  'material',
  'installation',
  'qc',
  'net_metering',
  'dbt_tracking',
  'completed',
  'cancelled',
] as const;
export type ProjectSuryaGharState = (typeof PROJECT_SURYA_GHAR_STATES)[number];
export type ProjectSuryaGharEvent =
  | 'create'
  | 'load.enhance'
  | 'survey.complete'
  | 'load.sanctioned'
  | 'registration.approved'
  | 'feasibility.approved'
  | 'agreement.signed'
  | 'material.delivered'
  | 'installation.complete'
  | 'qc.signoff'
  | 'net_meter.installed'
  | 'subsidy.credited'
  | 'cancel';

export interface ProjectSuryaGharRecord {
  state: ProjectSuryaGharState | null;
  /** The survey found the sanctioned load too low for the system size. */
  loadEnhancementRequired: boolean;
  /** Every document the current stage's requirement template needs is in the vault. */
  documentsComplete: boolean;
  /** The `subsidy_gates` row for the current stage is `approved` (see the subsidy gate machine). */
  gateApproved: boolean;
  /** `subsidy_applications.sanctioned_load_kw`, locked once feasibility is approved. */
  sanctionedLoadKw: string | null;
  /** Every DCR/ALMM serial on the project is validated. */
  dcrSerialsValidated: boolean;
  /** The DBT credit to the customer is recorded. */
  subsidyCredited: boolean;
}

export interface ProjectSuryaGharParams {
  reason?: string | null;
}

type G = Guard<ProjectSuryaGharRecord, ProjectSuryaGharParams>;

const documents: G = {
  description: "the stage's required documents are in the vault (PRJ-03)",
  check: (record) =>
    record.documentsComplete
      ? undefined
      : { code: 'validation_failed', reason: 'documents_missing' },
};

const gate: G = {
  description: "the stage's subsidy gate is approved",
  check: (record) =>
    record.gateApproved ? undefined : { code: 'conflict', reason: 'subsidy_gate_open' },
};

const loadNeeded: G = {
  description: 'the survey found that the load must be enhanced',
  check: (record) =>
    record.loadEnhancementRequired
      ? undefined
      : { code: 'conflict', reason: 'load_enhancement_not_needed' },
};

const loadNotNeeded: G = {
  description: 'no load enhancement is needed',
  check: (record) =>
    record.loadEnhancementRequired
      ? { code: 'conflict', reason: 'load_enhancement_required' }
      : undefined,
};

const sanctionedLoad: G = {
  description: 'the sanctioned load is recorded',
  check: (record) =>
    record.sanctionedLoadKw
      ? undefined
      : { code: 'validation_failed', reason: 'sanctioned_load_missing' },
};

const dcrSerials: G = {
  description: 'every DCR/ALMM serial is validated',
  check: (record) =>
    record.dcrSerialsValidated
      ? undefined
      : { code: 'conflict', reason: 'dcr_serials_unvalidated' },
};

const credited: G = {
  description: 'the DBT subsidy credit is recorded',
  check: (record) =>
    record.subsidyCredited ? undefined : { code: 'conflict', reason: 'subsidy_not_credited' },
};

const OPEN_STATES = PROJECT_SURYA_GHAR_STATES.filter(
  (s): s is Exclude<ProjectSuryaGharState, 'completed' | 'cancelled'> =>
    s !== 'completed' && s !== 'cancelled',
);

/**
 * PM Surya Ghar rooftop subsidy flow (BLUEPRINT §8.5, PRD PRJ-02). Each approval stage waits for
 * its `subsidy_gates` row; rejection and resubmission loop inside the subsidy gate machine, so the
 * project stays at its stage until the gate is approved.
 */
export const projectSuryaGharMachine = defineMachine<
  ProjectSuryaGharState,
  ProjectSuryaGharEvent,
  ProjectSuryaGharRecord,
  ProjectSuryaGharParams
>({
  name: 'project_surya_ghar',
  title: 'Project, PM Surya Ghar flow',
  summary:
    "`subsidy_applications.state`, the stage of a PM Surya Ghar project (the project's own state stays active until the flow completes or is cancelled); the stages are the blueprint sequence survey → load enhancement (when required) → portal registration → feasibility → agreement → material → installation → QC → net-meter/JIR → DBT tracking.",
  sources: ['BLUEPRINT §8.5, §19 item 2', 'PRD PRJ-02, PRJ-03'],
  states: PROJECT_SURYA_GHAR_STATES,
  initial: 'survey',
  terminal: ['completed', 'cancelled'],
  proposedStates: ['completed', 'cancelled'],
  stored: {
    table: 'subsidy_applications',
    stateColumn: 'state',
    changedAtColumn: 'state_changed_at',
  },
  stateNotes: {
    load_enhancement: 'Only when the survey finds the sanctioned load too low.',
    feasibility: 'Approval locks the sanctioned load.',
    material: 'Material is dispatched to the site; DCR/ALMM serials are validated first.',
    net_metering: 'Net meter installed and the JIR recorded.',
  },
  transitions: [
    {
      from: 'new',
      event: 'create',
      emits: 'projects.subsidy.opened',
      to: 'survey',
      permission: 'projects.write',
      scope: 'entity',
      system: true,
      effects: [{ key: 'open_gates', description: 'create the subsidy application and its gates' }],
      note: 'The platform opens the flow when it drafts the project from a confirmed rooftop subsidy order; a Project Manager opens it for a project made by hand or drafted before.',
    },
    {
      from: ['survey'],
      event: 'load.enhance',
      emits: 'projects.subsidy.stage_moved',
      to: 'load_enhancement',
      permission: 'projects.write',
      guard: allOf(loadNeeded, documents),
    },
    {
      from: ['survey'],
      event: 'survey.complete',
      emits: 'projects.subsidy.stage_moved',
      to: 'portal_registration',
      permission: 'projects.write',
      guard: allOf(loadNotNeeded, documents),
    },
    {
      from: ['load_enhancement'],
      event: 'load.sanctioned',
      emits: 'projects.subsidy.stage_moved',
      to: 'portal_registration',
      permission: 'projects.write',
      guard: documents,
    },
    {
      from: ['portal_registration'],
      event: 'registration.approved',
      emits: 'projects.subsidy.stage_moved',
      to: 'feasibility',
      permission: 'projects.gate.approve',
      scope: 'entity',
      guard: allOf(gate, documents),
    },
    {
      from: ['feasibility'],
      event: 'feasibility.approved',
      emits: 'projects.subsidy.stage_moved',
      to: 'agreement',
      permission: 'projects.gate.approve',
      scope: 'entity',
      guard: allOf(gate, documents, sanctionedLoad),
      effects: [
        {
          key: 'lock_sanctioned_load',
          description: 'lock `sanctioned_load_kw`; later sizing may not exceed it',
        },
      ],
    },
    {
      from: ['agreement'],
      event: 'agreement.signed',
      emits: 'projects.subsidy.stage_moved',
      to: 'material',
      permission: 'projects.write',
      guard: documents,
    },
    {
      from: ['material'],
      event: 'material.delivered',
      emits: 'projects.subsidy.stage_moved',
      to: 'installation',
      permission: 'projects.write',
      guard: dcrSerials,
      note: "The order's solar modules must all be DCR items (question 5 (a)), and every module serial that went out on the order's departed and delivered dispatches DCR-valid, at least one (J8, `app.project_dcr_problems()`); the dispatch machine refuses to leave `ready` with the same serials.",
    },
    {
      from: ['installation'],
      event: 'installation.complete',
      emits: 'projects.subsidy.stage_moved',
      to: 'qc',
      permission: 'projects.write',
      guard: documents,
    },
    {
      from: ['qc'],
      event: 'qc.signoff',
      emits: 'projects.subsidy.stage_moved',
      to: 'net_metering',
      permission: 'projects.qc.signoff',
      scope: 'entity',
      guard: documents,
      note: "J6's signed-off inspection is read here once J6 is built; until then the permission signs off.",
    },
    {
      from: ['net_metering'],
      event: 'net_meter.installed',
      emits: 'projects.subsidy.stage_moved',
      to: 'dbt_tracking',
      permission: 'projects.gate.approve',
      scope: 'entity',
      guard: allOf(gate, documents),
      // J11: the handover at the net meter's approval (question 11 (a)): the system is
      // commissioned and its certificates filed, and the customer's warranty, kit and CMC do not
      // wait for the DBT credit.
      effects: [
        {
          key: 'register_warranty',
          description: 'record the handover and register the warranty per installed serial (J11)',
        },
        {
          key: 'handover_kit',
          description: 'print the handover kit and send it on WhatsApp (J11)',
        },
        { key: 'cmc_register', description: 'open the CMC register entry (PRJ-07, J11)' },
      ],
    },
    {
      from: ['dbt_tracking'],
      event: 'subsidy.credited',
      emits: 'projects.subsidy.stage_moved',
      to: 'completed',
      permission: 'projects.write',
      scope: 'entity',
      guard: credited,
    },
    {
      from: OPEN_STATES,
      event: 'cancel',
      emits: 'projects.subsidy.stage_moved',
      to: 'cancelled',
      permission: 'projects.write',
      scope: 'entity',
      guard: reasonGiven(),
      proposed: true,
    },
  ],
});
