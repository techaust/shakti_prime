/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// Ingestion: website enquiries through `POST /api/v1/ingest/leads` with each company's load key
// and a Turnstile answer, at NFR-02's 10,000 leads a day spread over business hours (8 AM to
// 10 PM), with bursts of `LOAD_BURST` times that rate, as a campaign brings. The route makes the
// lead and gives it to a caller in the same request (`crm.lead.ingest`), so its answer time is the
// time from ingestion to assignment, held to NFR-01's 10 seconds; every answer is also checked.
//
// It runs on this machine only (the owner's decision of 30-11-2026; `run.js` refuses it on
// a hosted site): the Turnstile answer is Cloudflare's published dummy answer, which only Cloudflare's
// test secret accepts, and a local `next start` holds that secret while a hosted site holds a real one
// (docs/04-architecture-appendix/load-test.md §5).
/* global __ENV, __VU, __ITER */
import { check } from 'k6';
import http from 'k6/http';
import { Counter } from 'k6/metrics';
import { madeUpMobile, madeUpPerson } from '../lib/made-up.js';
import { ACCOUNTS, metrics, TARGET, uuid } from '../lib/k6.js';

/** Business hours: 8 AM to 10 PM (NFR-03's window), when the day's enquiries arrive. */
const BUSINESS_SECONDS = 14 * 3600;
/** One key takes 60 enquiries a minute (docs/06-api.md §1); a run stays below it. */
const PER_KEY_PER_SECOND = 1;

/** Cloudflare's published dummy answer, which its test secret accepts. */
const TEST_ANSWER = 'XXXX.DUMMY.TOKEN.XXXX';

const outcomes = new Counter('load_ingested_leads');

/** Enquiries a second: the day's rate over business hours, and the bursts. */
export function ingestionRates() {
  const perDay = Number(__ENV.LOAD_LEADS_PER_DAY ?? '10000');
  const burst = Number(__ENV.LOAD_BURST ?? '10');
  const keys = ACCOUNTS.ingestKeys.length;
  if (keys === 0) throw new Error('the accounts file holds no website keys');
  const base = perDay / BUSINESS_SECONDS;
  const peak = base * burst;
  if (peak > keys * PER_KEY_PER_SECOND) {
    throw new Error(
      `A burst of ${peak.toFixed(2)} enquiries a second is above what ${String(keys)} keys take (60 a minute each).`,
    );
  }
  return { base, peak };
}

export function ingestionConfig(minutes) {
  const { base, peak } = ingestionRates();
  // Rates in enquiries a minute, rounded up so a short run still sends some.
  const perMinute = (rate) => Math.max(1, Math.ceil(rate * 60));
  const s = (fraction) => `${String(Math.max(1, Math.round(minutes * 60 * fraction)))}s`;
  return {
    executor: 'ramping-arrival-rate',
    exec: 'ingestion',
    timeUnit: '1m',
    startRate: perMinute(base),
    preAllocatedVUs: 5,
    maxVUs: 50,
    // The day's rate, a burst, the day's rate, a second burst, and the day's rate to the end.
    stages: [
      { target: perMinute(base), duration: s(0.25) },
      { target: perMinute(peak), duration: s(0.05) },
      { target: perMinute(peak), duration: s(0.15) },
      { target: perMinute(base), duration: s(0.05) },
      { target: perMinute(base), duration: s(0.15) },
      { target: perMinute(peak), duration: s(0.05) },
      { target: perMinute(peak), duration: s(0.1) },
      { target: perMinute(base), duration: s(0.05) },
      { target: perMinute(base), duration: s(0.15) },
    ],
  };
}

export function ingestionIteration() {
  const key = ACCOUNTS.ingestKeys[(__VU + __ITER) % ACCOUNTS.ingestKeys.length];
  // Numbers below 1,000,000, the block the seed leaves to this run (`seed/state.ts`), counted from
  // the run's start in seconds, so they differ from the seed's and, mostly, from earlier runs'.
  const n = (Math.floor(Date.now() / 1000) % 10_000) * 100 + ((__VU * 7 + __ITER) % 100);
  const person = madeUpPerson(n);
  const res = http.post(
    `${TARGET.origin}/api/v1/ingest/leads`,
    JSON.stringify({
      entityCode: key.entityCode,
      name: person.name,
      phone: madeUpMobile(n),
      pin: person.pin,
      segment: n % 10 < 7 ? 'farmer_pumps' : 'residential_rooftop',
      message: 'Load test enquiry',
      turnstileToken: TEST_ANSWER,
    }),
    {
      headers: {
        'content-type': 'application/json',
        'x-ingest-key': key.key,
        'idempotency-key': uuid(),
      },
      redirects: 0,
      tags: { name: 'ingest lead' },
      timeout: '30s',
    },
  );
  let outcome;
  try {
    outcome = res.status === 200 ? res.json('outcome') : undefined;
  } catch {
    outcome = undefined;
  }
  check(res, { 'ingest lead answered with a lead': () => outcome !== undefined });
  if (outcome !== undefined) outcomes.add(1, { outcome: String(outcome) });
  else outcomes.add(0, { refused: String(res.status) });
  metrics.ingestion.add(res.timings.duration);
}
