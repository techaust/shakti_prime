import type { SubsidyStage } from '@shakti/contracts';

/** A rooftop's ten stages, in the order they run. */
export const ROOFTOP_STAGES = [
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
] as const satisfies readonly SubsidyStage[];
