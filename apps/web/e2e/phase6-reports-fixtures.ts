// What the G6 shadow reports journey (`e2e/phase6-reports.spec.ts`) and its seed
// (`e2e/setup/phase6-reports.ts`) agree on. No database code here, so the journey runs inside the
// Linux snapshot container too.
//
// The journey's own rows, which no other journey touches: in RCREF, two customers with a lead each,
// a project of the first with its survey step, a crew, and in one week of July 2025 the Sizing &
// Quote agent's and the Project Orchestrator's suggestions recorded in Shadow, with what a person
// did after them, all written once with fixed ids. The reports are opened at that week through
// their period inputs, so every figure is the seed's alone. Every name and figure is made up.

export const PHASE6_REPORTS = {
  company: { entityId: 4, name: 'RCREF' },
  /** The week, as the period inputs take it (DD-MM-YYYY) and as the reports show it. */
  from: '07-07-2025',
  to: '13-07-2025',
  /** The same week as the address carries it. */
  fromIso: '2025-07-07',
  toIso: '2025-07-13',
  customers: ['Bhanwar Lal Jat', 'Sita Ram Gurjar'],
  items: { pump: 'Solar pump set 5 HP', cable: 'Pump cable 4 sq mm' },
  crew: 'Chomu survey crew',
  projectNo: 'G6J/PRJ/0001',
} as const;
