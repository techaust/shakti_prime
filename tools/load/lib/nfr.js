// The thresholds of a load run: NFR-01's targets (docs/02-prd.md §5, BLUEPRINT §6.4), each a k6
// metric named after its requirement, and the share of answers that must be as expected. NFR-02
// (100 concurrent users, 10,000 leads a day) is the load itself, set by the scenarios. Pure, so
// `node --test` checks the table (`summary.test.mjs`).

/** Each requirement, the metric that measures it, and its k6 threshold. */
export const REQUIREMENTS = [
  {
    key: 'interaction',
    requirement: 'NFR-01 p95 interaction < 300 ms',
    metric: 'nfr01_p95_interaction_under_300ms',
    threshold: 'p(95)<300',
    stat: 'p(95)',
    unit: 'ms',
  },
  {
    key: 'ingestion',
    requirement: 'NFR-01 ingestion → assignment < 10 s',
    metric: 'nfr01_ingestion_to_assignment_under_10s',
    threshold: 'max<10000',
    stat: 'max',
    unit: 'ms',
  },
  {
    key: 'import',
    requirement: 'NFR-01 50k-row import < 5 min',
    metric: 'nfr01_import_50k_rows_under_5min',
    threshold: 'max<300000',
    stat: 'max',
    unit: 'ms',
  },
];

/** The checks every answer passes: at least 99 % of them, or the run did not measure the app. */
export const CHECKS_THRESHOLD = 'rate>0.99';

/** The k6 `thresholds` option for the requirements a run measures. */
export function thresholdsFor(keys) {
  const thresholds = { checks: [CHECKS_THRESHOLD] };
  for (const r of REQUIREMENTS) {
    if (keys.includes(r.key)) thresholds[r.metric] = [r.threshold];
  }
  return thresholds;
}

/** A requirement by its key. */
export function requirement(key) {
  const found = REQUIREMENTS.find((r) => r.key === key);
  if (found === undefined) throw new Error(`no requirement ${key}`);
  return found;
}
