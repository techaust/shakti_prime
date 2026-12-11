import { DATABASE_JOBS } from '@shakti/contracts';
import { asMigrator, closeDb, principalFor } from '@shakti/db/testing';
import {
  executeQuery,
  istCalendarDate,
  memoryKeyValue,
  readAlertCounts,
  spendKey,
} from '@shakti/domain';
import { afterAll, describe, expect, it } from 'vitest';
import { memoryAlertSink } from '../src/observability/alerts';
import type { BackupListing } from '../src/workers/backup-age';
import { runJobsCheck } from '../src/workers/jobs-check';

afterAll(async () => {
  await closeDb();
});

describe('the hourly check of the scheduled jobs (audit 2026-10, DATA-3)', () => {
  it('reads every job as the worker principal and tells each problem once per job and run', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    // A year from now every job that ever ran is late. The outbox purge runs here once and records
    // it, so that one at least has a problem to tell (review L8); no migration runs it, and
    // pg_cron runs nothing in the test database, so without this the case passed only after the db
    // suite's retention test had run on the same database (p3-fixes review, finding 2).
    await asMigrator((m) => m`call app.purge_outbox_events()`);
    const now = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const first = await runJobsCheck({ requestId: 'jobs-check-1', keyValue, alerts, now });
    expect(first.jobs).toBe(DATABASE_JOBS.length);
    expect(first.problems).toBeGreaterThan(0);
    // The same check raises the Phase 2 alerts on what the database holds now (tested below):
    // `alerted` counts every alert raised, and each job's problem is told once.
    expect(first.alerted).toBe(alerts.alerts.length);
    const problems = () => alerts.alerts.filter((a) => a.name === 'job.problem');
    expect(problems()).toHaveLength(first.problems);
    expect(problems()).toContainEqual({
      name: 'job.problem',
      fields: { job: 'outbox-events-purge', problem: 'late' },
    });
    for (const alert of problems()) {
      expect(Object.keys(alert.fields).sort()).toEqual(['job', 'problem']);
    }
    const told = alerts.alerts.length;
    const again = await runJobsCheck({ requestId: 'jobs-check-2', keyValue, alerts, now });
    expect(again).toEqual({ ...first, alerted: 0 });
    expect(alerts.alerts).toHaveLength(told);
  });

  it('tells of a run that has gone on past its time limit as stuck (review M2)', async () => {
    // pg_cron's record of a run of the idempotency purge that started an hour ago and never ended,
    // numbered past every real run (the table owner may not draw from pg_cron's sequence).
    const [run] = await asMigrator(
      (m) => m<{ runid: string }[]>`
        insert into cron.job_run_details (jobid, runid, database, username, command, status,
                                          start_time)
        select j.jobid,
               (select coalesce(max(d.runid), 0) + 1000000 from cron.job_run_details d),
               j.database, j.username, j.command, 'running', now() - interval '1 hour'
          from cron.job j where j.jobname = 'idempotency-keys-purge'
        returning runid::text`,
    );
    try {
      const alerts = memoryAlertSink();
      const answer = await runJobsCheck({
        requestId: 'jobs-check-stuck',
        keyValue: memoryKeyValue(),
        alerts,
      });
      expect(answer.problems).toBeGreaterThan(0);
      expect(alerts.alerts).toContainEqual({
        name: 'job.problem',
        fields: { job: 'idempotency-keys-purge', problem: 'stuck' },
      });
    } finally {
      await asMigrator(
        (m) => m`delete from cron.job_run_details where runid = ${run?.runid ?? '0'}::bigint`,
      );
    }
  });

  it('finds nothing late on a database whose jobs have not yet been due', async () => {
    const alerts = memoryAlertSink();
    const answer = await runJobsCheck({
      requestId: 'jobs-check-3',
      keyValue: memoryKeyValue(),
      alerts,
      now: new Date(0),
    });
    // At the epoch no run is in the past, so nothing is late; a failure would still be told.
    expect(answer.jobs).toBe(DATABASE_JOBS.length);
    expect(alerts.alerts.filter((a) => a.fields.problem === 'late')).toEqual([]);
  });
});

describe('the age of the newest database copy in the same check (docs/05-database.md §10)', () => {
  const at = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);
  const listing = (copies: { key: string; at: Date }[], fails = false): BackupListing => ({
    newest: () =>
      fails
        ? Promise.reject(new Error('AccessDenied'))
        : Promise.resolve([...copies].sort((a, b) => b.at.getTime() - a.at.getTime())[0]),
  });
  const backupAlerts = (alerts: ReturnType<typeof memoryAlertSink>) =>
    alerts.alerts.filter((a) => a.fields.job === 'database-backup');

  it('says nothing while the newest copy is under 25 hours old', async () => {
    const alerts = memoryAlertSink();
    const answer = await runJobsCheck({
      requestId: 'backup-age-1',
      keyValue: memoryKeyValue(),
      alerts,
      backups: { listing: listing([{ key: 'a', at: at(24) }]), environment: 'production' },
    });
    // Every database job, and the newest copy's age.
    expect(answer.jobs).toBe(DATABASE_JOBS.length + 1);
    expect(backupAlerts(alerts)).toEqual([]);
  });

  it('tells the owner once per newest copy when it is late, and when there is none', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const late = { listing: listing([{ key: 'a', at: at(26) }]), environment: 'production' };
    await runJobsCheck({ requestId: 'backup-age-2', keyValue, alerts, backups: late });
    await runJobsCheck({ requestId: 'backup-age-3', keyValue, alerts, backups: late });
    expect(backupAlerts(alerts)).toEqual([
      { name: 'job.problem', fields: { job: 'database-backup', problem: 'late' } },
    ]);
    // A later copy that is late again is a new problem.
    const later = { listing: listing([{ key: 'b', at: at(25.5) }]), environment: 'production' };
    await runJobsCheck({ requestId: 'backup-age-4', keyValue, alerts, backups: later });
    expect(backupAlerts(alerts)).toHaveLength(2);
    const none = { listing: listing([]), environment: 'production' };
    await runJobsCheck({ requestId: 'backup-age-5', keyValue, alerts, backups: none });
    expect(backupAlerts(alerts).at(-1)?.fields).toEqual({
      job: 'database-backup',
      problem: 'missing',
    });
  });

  it('tells the owner when the copies cannot be listed at all', async () => {
    const alerts = memoryAlertSink();
    const answer = await runJobsCheck({
      requestId: 'backup-age-6',
      keyValue: memoryKeyValue(),
      alerts,
      backups: { listing: listing([], true), environment: 'production' },
    });
    expect(answer.problems).toBeGreaterThan(0);
    expect(backupAlerts(alerts)).toEqual([
      { name: 'job.problem', fields: { job: 'database-backup', problem: 'failed' } },
    ]);
  });

  it('checks no copies where no bucket is named (dev, staging and the suites)', async () => {
    const alerts = memoryAlertSink();
    const answer = await runJobsCheck({
      requestId: 'backup-age-7',
      keyValue: memoryKeyValue(),
      alerts,
      backups: null,
    });
    expect(answer.jobs).toBe(DATABASE_JOBS.length);
    expect(backupAlerts(alerts)).toEqual([]);
  });
});

describe('the Phase 2 alerts in the same check (docs/03-roadmap-appendix/phase2.md §8.1)', () => {
  it('raises the alerts the store’s figures call for, once each however often it runs', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const now = new Date();
    const day = istCalendarDate(now);
    // Ask the Business at ₹800 of its ₹1,000 a day; the Playbook at ₹239.99 of its ₹300 (below).
    await keyValue.set(spendKey('knowledge:ask', null, day), '80000', 3_600);
    await keyValue.set(spendKey('knowledge:playbook', null, day), '23999', 3_600);
    // The Concierge in Shakti Supreme at ₹400 of its own ₹500 a company.
    await keyValue.set(spendKey('agent:concierge', 1, day), '40000', 3_600);
    // 200 of the starting limit's 250 conversations, in this hour's bucket.
    const hour = Math.floor(now.getTime() / 3_600_000);
    await keyValue.set(`whatsapp:budget:hour:${String(hour)}`, '200', 3_600);
    for (const run of [1, 2, 3]) {
      await runJobsCheck({
        requestId: `phase2-${String(run)}`,
        keyValue,
        alerts,
        now,
        backups: null,
      });
    }
    const phase2 = alerts.alerts.filter((a) => a.name !== 'job.problem');
    const named = (name: string) => phase2.filter((a) => a.name === name);
    expect(
      named('ai.spend_high')
        .map((a) => a.fields.subject)
        .sort(),
    ).toEqual(['concierge:SS', 'knowledge:ask:group']);
    expect(named('whatsapp.budget_high')).toEqual([
      {
        name: 'whatsapp.budget_high',
        fields: { subject: 'portfolio', used: 200, limit: 250 },
      },
    ]);
    // Each alert once, though the check ran three times.
    const keys = phase2.map((a) => `${a.name}:${String(a.fields.subject)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('a fault in the Phase 2 alerts never silences the jobs’ own (the lead, 20-11-2026)', () => {
  it('raises the jobs’ alerts first, tells the fault once a day, and still answers', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    // A year on, so the jobs have problems to tell; the counts are read as a General Manager,
    // whom `app.alert_counts()` refuses, so the read fails as a broken grant would.
    const now = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    const refused = () =>
      executeQuery(principalFor('general_manager', [1]), { requestId: 'refused' }, readAlertCounts);
    await expect(refused()).rejects.toThrow();
    // G3: the Phase 3 alerts, which run after these, read nothing here, so the fault stays last.
    const quiet = {
      readStockAlertCounts: () => Promise.resolve({ companies: [] }),
      readStockLedger: () => Promise.resolve([]),
    };
    const options = { keyValue, alerts, now, backups: null, readAlertCounts: refused, ...quiet };
    const first = await runJobsCheck({ requestId: 'phase2-fault-1', ...options });
    const jobProblems = alerts.alerts.filter(
      (a) => a.name === 'job.problem' && a.fields.job !== 'phase2-alerts',
    );
    expect(jobProblems.length).toBeGreaterThan(0);
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'phase2-alerts', problem: 'failed' },
    });
    // The fault is the last alert: the jobs' own were raised before the Phase 2 read.
    expect(alerts.alerts.at(-1)?.fields.job).toBe('phase2-alerts');
    expect(first.problems).toBe(jobProblems.length + 1);
    expect(first.alerted).toBe(alerts.alerts.length);
    const again = await runJobsCheck({ requestId: 'phase2-fault-2', ...options });
    expect(again).toEqual({ ...first, alerted: 0 });
    expect(alerts.alerts.filter((a) => a.fields.job === 'phase2-alerts')).toHaveLength(1);
  });

  it('tells Phase 2 alerts that run past their time as failed, and still answers in time', async () => {
    const alerts = memoryAlertSink();
    // A read that never answers, as a database or store that hangs would.
    const hanging = () => new Promise<never>(() => undefined);
    const started = Date.now();
    const answer = await runJobsCheck({
      requestId: 'phase2-timeout',
      keyValue: memoryKeyValue(),
      alerts,
      backups: null,
      readAlertCounts: hanging,
      phase2TimeoutMs: 200,
    });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'phase2-alerts', problem: 'failed' },
    });
    expect(answer.alerted).toBe(alerts.alerts.length);
  });
});

describe('a fault in the Phase 4 alerts never silences the jobs’ own or Phase 2’s (G4)', () => {
  it('raises the others first, tells the fault once a day, and still answers', async () => {
    const keyValue = memoryKeyValue();
    const alerts = memoryAlertSink();
    const now = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
    // A read that fails, as a broken grant on `app.field_alert_counts()` would.
    const broken = () => Promise.reject(new Error('the counts could not be read'));
    const options = { keyValue, alerts, now, backups: null, readFieldAlertCounts: broken };
    const first = await runJobsCheck({ requestId: 'phase4-fault-1', ...options });
    const others = alerts.alerts.filter((a) => a.fields.job !== 'phase4-alerts');
    expect(others.filter((a) => a.name === 'job.problem').length).toBeGreaterThan(0);
    expect(others.map((a) => a.fields.job)).not.toContain('phase2-alerts');
    // The fault is the last alert: the jobs' and Phase 2's were raised before the Phase 4 read.
    expect(alerts.alerts.at(-1)).toEqual({
      name: 'job.problem',
      fields: { job: 'phase4-alerts', problem: 'failed' },
    });
    expect(first.problems).toBe(others.filter((a) => a.name === 'job.problem').length + 1);
    expect(first.alerted).toBe(alerts.alerts.length);
    const again = await runJobsCheck({ requestId: 'phase4-fault-2', ...options });
    expect(again).toEqual({ ...first, alerted: 0 });
    expect(alerts.alerts.filter((a) => a.fields.job === 'phase4-alerts')).toHaveLength(1);
  });

  it('tells Phase 4 alerts that run past their time as failed, and still answers in time', async () => {
    const alerts = memoryAlertSink();
    const hanging = () => new Promise<never>(() => undefined);
    const started = Date.now();
    const answer = await runJobsCheck({
      requestId: 'phase4-timeout',
      keyValue: memoryKeyValue(),
      alerts,
      backups: null,
      readFieldAlertCounts: hanging,
      phase4TimeoutMs: 200,
    });
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(alerts.alerts).toContainEqual({
      name: 'job.problem',
      fields: { job: 'phase4-alerts', problem: 'failed' },
    });
    expect(alerts.alerts.map((a) => a.fields.job)).not.toContain('phase2-alerts');
    expect(answer.alerted).toBe(alerts.alerts.length);
  });
});
