// The options every write of the load seed runs with, and the import's batches. No write of the seed
// publishes the outbox: no command it runs carries `onCommitted` (the nudge that would run a
// publisher in this process, `apps/web/src/workers/outbox.ts`), so against a hosted site every
// event it writes waits for that site's own publisher, and none of its other events is claimed
// here (review finding 2). On this machine, where no such publisher runs, `volume` delivers what
// waits once its writes have ended (`drain.ts`). `options.test.mjs` holds the seed to that.

/** What the audit rows record as the device of the seed's changes, as the demo loader does. */
export const LOAD_CLIENT = { ip: null, device: 'tools/load/seed' } as const;

/** The audit client and nothing else: no outbox nudge, no idempotency key. */
export const SEED_OPTIONS = { client: LOAD_CLIENT } as const;

/**
 * Commits an import job batch by batch, as the import worker does (`runImportCommit`) but without
 * its outbox nudge: `runBatch` runs one `imports.job.commit_batch` with `SEED_OPTIONS` and answers
 * the job, until it is no longer committing or `maxBatches` have run.
 */
export async function commitInBatches<Job extends { state: string }>(
  runBatch: (options: typeof SEED_OPTIONS) => Promise<Job>,
  maxBatches = 1_000,
): Promise<Job> {
  for (let batch = 1; ; batch++) {
    const job = await runBatch(SEED_OPTIONS);
    if (job.state !== 'committing') return job;
    if (batch >= maxBatches)
      throw new Error(`the import was still committing after ${String(batch)} batches`);
  }
}
