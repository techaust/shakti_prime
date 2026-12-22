// Whether the load harness works (docs/04-architecture-appendix/load-test.md §6): CI runs every
// scenario once, briefly, on the smallest data against a local server, and reads the run's record
// here. It judges that each call the scenarios make was made and answered as expected, never how
// long one took: NFR-01's thresholds are for a real run. Pure, so `node --test` checks it.

/** Every server action the scenarios call, by scenario; `harness.test.mjs` reads them from the code. */
export const SCENARIO_ACTIONS = {
  callers: ['listCallQueue', 'loadCallLead', 'logCall', 'searchCallLeads'],
  sales: ['previewQuote', 'createQuote', 'previewOrder', 'createOrder'],
  import: [
    'startUpload',
    'finishUpload',
    'fileStatus',
    'startImport',
    'mapImportJob',
    'previewImportJob',
    'commitImportJob',
    'getImportJob',
  ],
  search: ['searchPalette'],
};

/** Every check a run of all five scenarios makes, by its name in k6's record. */
export const EXPECTED_CHECKS = [
  'ingest lead answered with a lead',
  ...Object.values(SCENARIO_ACTIONS)
    .flat()
    .map((action) => `${action} answered as expected`),
  'upload stored',
  'import committed',
];

/** The checks of a group and of the groups in it, whether k6 wrote them as a list or by name. */
function checksOf(group) {
  const own = Object.values(group?.checks ?? {});
  return [...own, ...Object.values(group?.groups ?? {}).flatMap(checksOf)];
}

/**
 * What stops the harness from being called working, one line each, from the summary k6 handed
 * `handleSummary` (the run's JSON record): an expected check no answer reached, or any check that
 * failed. Empty when the harness works.
 */
export function harnessProblems(data) {
  const checks = new Map(checksOf(data.root_group).map((c) => [c.name, c]));
  const problems = EXPECTED_CHECKS.filter((name) => (checks.get(name)?.passes ?? 0) === 0).map(
    (name) => `never passed: ${name}`,
  );
  for (const { name, passes, fails } of checks.values()) {
    if (fails > 0) problems.push(`failed ${String(fails)} of ${String(passes + fails)}: ${name}`);
  }
  return problems;
}
