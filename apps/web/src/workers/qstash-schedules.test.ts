import { describe, expect, it } from 'vitest';
import { qstashConfig } from './qstash';
import { hostedEnvironment, qstashSchedules, unsetBlankQStashUrl } from './qstash-schedules';
import { JOB_SCHEDULES } from './schedules';

const SITE = 'https://shaktiprime.com/api/v1/workers/outbox/publish';

describe('the QStash schedules of an environment', () => {
  it('names every production schedule for production, at its own site', () => {
    const schedules = qstashSchedules('production', SITE);
    expect(schedules.map((s) => s.scheduleId)).toEqual([
      'outbox-publish-production',
      'files-sweep-production',
      'lead-rescore-production',
      'duplicate-scan-production',
      'lead-anonymise-production',
      'quote-expire-production',
      'reservation-scan-production',
      'payments-due-production',
      'payment-reminders-production',
      'notification-scan-production',
      'jobs-check-production',
      'webhook-sweep-production',
      'procurement-reorder-production',
      'project-reminders-production',
      'agent-demotion-production',
      'eway-watch-production',
      'chief-briefing-production',
      'orchestrator-scan-production',
      'incentive-close-production',
    ]);
    for (const schedule of schedules) {
      expect(schedule.destination).toMatch(/^https:\/\/shaktiprime\.com\/api\/v1\/workers\//);
      expect(schedule.cron).toBe(JOB_SCHEDULES[schedule.route]);
    }
    expect(schedules.find((s) => s.route === 'outbox-publish')?.destination).toBe(SITE);
  });

  it('has one schedule per timed route, so the schedules and the monitors never drift', () => {
    for (const environment of ['dev', 'staging', 'production'] as const) {
      const routes = qstashSchedules(environment, SITE).map((s) => s.route);
      expect(routes.sort()).toEqual(Object.keys(JOB_SCHEDULES).sort());
    }
    const dev = qstashSchedules('dev', 'https://dev.shaktiprime.com');
    expect(dev.every((s) => s.scheduleId.endsWith('-dev'))).toBe(true);
    expect(dev.find((s) => s.route === 'quote-expire')?.destination).toBe(
      'https://dev.shaktiprime.com/api/v1/workers/quotes/expire',
    );
  });

  it('retries the nightly and daily jobs only; the next call covers a frequent one', () => {
    const retries = Object.fromEntries(
      qstashSchedules('production', SITE).map((s) => [s.route, s.retries]),
    );
    expect(retries).toEqual({
      'outbox-publish': 0,
      'files-sweep': 0,
      'lead-rescore': 3,
      'duplicate-scan': 3,
      'lead-anonymise': 3,
      'quote-expire': 3,
      'reservation-scan': 3,
      'payments-due': 3,
      'payment-reminders': 3,
      'notification-scan': 0,
      'jobs-check': 0,
      'webhook-sweep': 0,
      'procurement-reorder': 3,
      'project-reminders': 3,
      'agent-demotion': 3,
      'eway-watch': 0,
      'chief-briefing': 3,
      'orchestrator-scan': 3,
      'incentive-close': 3,
    });
  });

  it('accepts only the three hosted environments', () => {
    expect(hostedEnvironment('production')).toBe('production');
    expect(hostedEnvironment('staging')).toBe('staging');
    for (const value of ['local', 'prod', 'Production', '', undefined]) {
      expect(hostedEnvironment(value)).toBeUndefined();
    }
  });

  it('treats an empty or blank QSTASH_URL as unset, so the client uses its default address', () => {
    const base: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      QSTASH_TOKEN: 'qstash-token-for-tests',
      QSTASH_CURRENT_SIGNING_KEY: 'current-signing-key-for-tests',
      QSTASH_NEXT_SIGNING_KEY: 'next-signing-key-for-tests',
      BETTER_AUTH_URL: 'https://shaktiprime.com',
    };
    for (const blank of ['', '   ', '\t']) {
      const env: NodeJS.ProcessEnv = { ...base, QSTASH_URL: blank };
      expect(unsetBlankQStashUrl(env)).toBe(true);
      expect('QSTASH_URL' in env).toBe(false);
      expect(qstashConfig(env)?.baseUrl).toBeUndefined();
    }
    const regional: NodeJS.ProcessEnv = { ...base, QSTASH_URL: 'https://qstash-eu.example.io' };
    expect(unsetBlankQStashUrl(regional)).toBe(false);
    expect(qstashConfig(regional)?.baseUrl).toBe('https://qstash-eu.example.io');
    const unset: NodeJS.ProcessEnv = { ...base };
    expect(unsetBlankQStashUrl(unset)).toBe(false);
    expect('QSTASH_URL' in unset).toBe(false);
  });
});
