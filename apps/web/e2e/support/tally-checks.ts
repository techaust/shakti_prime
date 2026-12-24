// The held Tally checks of the journeys (`e2e/tally.spec.ts`) and their seed
// (`e2e/setup/tally-checks.ts`): one per project, of company 3, which the Executive reads and
// Accounts of company 1 does not. Every name and number is a test value for the journeys alone.
import type { ProjectName } from './users';

export const TALLY_CHECK_JOURNEY = {
  entityId: 3,
  tallyCompany: {
    'desktop-light': 'Agro Solar Hub journeys A',
    'desktop-dark': 'Agro Solar Hub journeys B',
    phone: 'Agro Solar Hub journeys C',
  } satisfies Record<ProjectName, string>,
  /** The records each check would mark removed. */
  records: 3,
} as const;
