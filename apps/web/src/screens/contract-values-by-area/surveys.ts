import type { SurveyKind, SurveyState } from '@shakti/contracts';

// Site surveys: the contract values browser code reads (see `contract-values.ts`).

// F3 field jobs in the app: the fields a survey of each kind answers, in the order the Survey tab
// shows them, and a survey's states.
export const SURVEY_FIELDS_WEB = {
  pump: [
    'pumpType',
    'drive',
    'pipeMaterial',
    'staticLevelM',
    'drawdownM',
    'deliveryHeightM',
    'pipeLengthM',
    'pipeInnerDiameterMm',
    'flowLph',
  ],
  rooftop: ['monthlyUnitsKwh', 'roofAreaSqm', 'sanctionedLoadKw'],
} as const satisfies Record<SurveyKind, readonly string[]>;

export const SURVEY_STATES_WEB = ['open', 'submitted'] as const satisfies readonly SurveyState[];
