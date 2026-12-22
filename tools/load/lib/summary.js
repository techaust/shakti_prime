/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// The record of a load run (k6's `handleSummary`): one row per requirement and per interaction it
// measured, with the value, the limit and whether it was met, as Markdown for the job summary and
// the results table of docs/04-architecture-appendix/load-test.md. Pure, so `node --test` checks it.
import { CLIENT_TIME, REQUIREMENTS } from './nfr.js';

function round(value) {
  return Math.round(value * 10) / 10;
}

/** `metric{tag:value}` → `value`, or the whole run for the metric itself. */
function scopeOf(name, metric) {
  if (name === metric) return 'all';
  const m = /\{([^:}]+):([^}]+)\}$/.exec(name);
  return m === null ? name : `${m[1]} ${m[2]}`;
}

/** Whether every threshold of a metric held. */
function met(entry, name) {
  if (name.startsWith(CLIENT_TIME.metric)) return 'reported';
  const thresholds = entry.thresholds ?? {};
  const results = Object.values(thresholds);
  if (results.length === 0) return 'no limit';
  return results.every((t) => t.ok) ? 'met' : 'missed';
}

/**
 * The rows of the run: each NFR-01 metric with its submetrics (a scenario, an interaction), then
 * the share of checks passed. `data` is k6's summary object.
 */
export function summaryRows(data) {
  const rows = [];
  const metrics = data.metrics ?? {};
  // Each requirement, then the interactions' client time beside the first.
  const measures = [
    REQUIREMENTS[0],
    { requirement: CLIENT_TIME.label, metric: CLIENT_TIME.metric, stat: 'p(95)', unit: 'ms' },
    ...REQUIREMENTS.slice(1),
  ];
  for (const r of measures) {
    const names = Object.keys(metrics)
      .filter((name) => name === r.metric || name.startsWith(`${r.metric}{`))
      .sort((a, b) => (a === r.metric ? -1 : b === r.metric ? 1 : a.localeCompare(b)));
    for (const name of names) {
      const values = metrics[name].values ?? {};
      if ((values.count ?? 0) === 0 && values[r.stat] === undefined) continue;
      rows.push({
        requirement: r.requirement,
        scope: scopeOf(name, r.metric),
        measured: values[r.stat] === undefined ? null : round(values[r.stat]),
        unit: r.unit,
        stat: r.stat,
        count: values.count ?? null,
        result: met(metrics[name], name),
      });
    }
  }
  const checks = metrics.checks;
  if (checks !== undefined) {
    const values = checks.values ?? {};
    rows.push({
      requirement: 'Answers as expected (at least 99 %)',
      scope: 'all',
      measured: values.rate === undefined ? null : round(values.rate * 100),
      unit: '%',
      stat: 'rate',
      count: (values.passes ?? 0) + (values.fails ?? 0),
      result: met(checks, 'checks'),
    });
  }
  return rows;
}

/** The run as a Markdown section: what ran, against what, and the table. */
export function summaryMarkdown(data, run) {
  const lines = [
    `### Load run: ${run.scenarios}`,
    '',
    `Target ${run.origin} (${run.kind}), ${run.duration}, started ${run.startedAt}.`,
    '',
    `Runner: ${run.runner}. Network baseline: ${
      run.baselineMs === null ? 'not measured' : `${String(run.baselineMs)} ms`
    }, the median of 20 round trips from the runner to the site's health route before the run.`,
    "The NFR-01 interaction rows are the client time less that baseline, the app's share of each",
    'interaction; the client time rows are as k6 measured them, the trip from the runner included.',
    'Ingestion and the import are client times.',
    '',
    '| Requirement | Scope | Measured | Samples | Result |',
    '|---|---|---|---|---|',
  ];
  for (const row of summaryRows(data)) {
    const measured =
      row.measured === null ? 'none' : `${String(row.measured)} ${row.unit} (${row.stat})`;
    lines.push(
      `| ${row.requirement} | ${row.scope} | ${measured} | ${row.count === null ? '' : String(row.count)} | ${row.result} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
