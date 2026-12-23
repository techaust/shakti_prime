// Whether the load harness works (docs/04-architecture-appendix/load-test.md §6): CI runs every
// scenario once, briefly, on the smallest data against a local server, and reads the run's record
// here. It judges that each call the scenarios make was made and answered as expected, never how
// long one took: NFR-01's thresholds are for a real run. A dropped connection says nothing about
// the harness, so a few unexpected answers are a warning. Pure, so `node --test` checks it.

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

/** The share of a run's answers that may be other than expected: one in a hundred. */
const TOLERATED = 1 / 100;

/**
 * The verdict on a run, from the summary k6 handed `handleSummary` (its JSON record), one line for
 * each thing found. `problems` stop the harness from being called working: an expected check that
 * no answer passed, however few the failures, and every check that failed once more than one answer
 * in a hundred did. `warnings` are the failures of a run within that share.
 */
export function harnessVerdict(data) {
  const checks = new Map(checksOf(data.root_group).map((c) => [c.name, c]));
  const never = EXPECTED_CHECKS.filter((name) => (checks.get(name)?.passes ?? 0) === 0).map(
    (name) => `never passed: ${name}`,
  );
  let answers = 0;
  let unexpected = 0;
  const failed = [];
  for (const { name, passes, fails } of checks.values()) {
    answers += passes + fails;
    unexpected += fails;
    if (fails > 0) failed.push(`failed ${String(fails)} of ${String(passes + fails)}: ${name}`);
  }
  if (unexpected <= answers * TOLERATED) return { problems: never, warnings: failed };
  const share = `${String(unexpected)} of ${String(answers)} answers were not as expected, more than one in a hundred`;
  return { problems: [...never, share, ...failed], warnings: [] };
}
