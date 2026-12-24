import type {
  KnowledgeFileState,
  KnowledgeSensitivity,
  KnowledgeSourceType,
} from '@shakti/contracts';

// The Knowledge Vault and the Playbook: the contract values browser code reads (see `contract-values.ts`).

/** A Knowledge Vault file's status, each named under `knowledge.state`. */
export const KNOWLEDGE_FILE_STATE_VALUES = [
  'waiting',
  'indexed',
  'failed',
  'unavailable',
  'archived',
] as const satisfies readonly KnowledgeFileState[];

/** Who may find a vault file, each named under `knowledge.sensitivity`. */
export const KNOWLEDGE_SENSITIVITY_VALUES = [
  'staff_ai_ok',
  'management',
  'exec_only',
] as const satisfies readonly KnowledgeSensitivity[];

/** What a vault file is, each named under `knowledge.source`. */
export const KNOWLEDGE_SOURCE_VALUES = [
  'pdf',
  'photo',
  'word',
  'excel',
  'audio',
] as const satisfies readonly KnowledgeSourceType[];

/** `PLAYBOOK_DIRECTIVE_TYPES` (`@shakti/contracts`). */
export const PLAYBOOK_TYPE_VALUES = ['policy', 'priority', 'target', 'sop', 'faq', 'tone'] as const;

/** `PLAYBOOK_AUDIENCES` (`@shakti/contracts`). */
export const PLAYBOOK_AUDIENCE_VALUES = ['customer', 'staff', 'management'] as const;

/** `PLAYBOOK_DIRECTIVE_STATES` (`@shakti/contracts`). */
export const PLAYBOOK_STATE_VALUES = ['draft', 'approved', 'retired'] as const;

/** `PLAYBOOK_RESOLUTIONS` (`@shakti/contracts`). */
export const PLAYBOOK_RESOLUTION_VALUES = ['not_a_conflict', 'other_retired'] as const;
