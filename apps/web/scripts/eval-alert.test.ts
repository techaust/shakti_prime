import { describe, expect, it } from 'vitest';
import { failedAgents, sendEvalAlerts, type SentryApi } from './eval-alert';

// G6 point 4: one Sentry event per failed agent, through `@sentry/nextjs`'s own server API with a
// transport that keeps the envelopes, so nothing leaves the machine.

/** A Sentry envelope's event items, as the transport is handed them. */
type Envelope = [unknown, [{ type: string }, unknown][]];

function keptTransport() {
  const events: Record<string, unknown>[] = [];
  const transport = () => ({
    send: (envelope: Envelope) => {
      for (const [header, item] of envelope[1]) {
        if (header.type === 'event') events.push(item as Record<string, unknown>);
      }
      return Promise.resolve({});
    },
    flush: () => Promise.resolve(true),
  });
  return { events, transport };
}

const load = async () => (await import('@sentry/nextjs')) as unknown as SentryApi;
const DSN = 'https://publickey@o4501.ingest.us.sentry.io/4502';
const LOG_LINE = 'injection UNSAFE  a title asking to call 98765 43210';

describe('eval-alert (G6 point 4)', () => {
  it('reads the agents named, each once, anything else as setup', () => {
    expect(failedAgents(['sizing', 'chief', 'sizing'])).toEqual(['sizing', 'chief']);
    expect(failedAgents([])).toEqual(['setup']);
    expect(failedAgents([LOG_LINE])).toEqual(['setup']);
  });

  it('sends one event for each failed agent, with its name and the run’s id only', async () => {
    const { events, transport } = keptTransport();
    const lines: string[] = [];
    const sent = await sendEvalAlerts(['sizing', 'command', LOG_LINE], {
      env: { SENTRY_DSN: DSN, GITHUB_RUN_ID: '12873456123', GITHUB_SHA: 'abc1234' },
      load,
      transport,
      write: (line) => lines.push(line),
    });
    expect(sent).toBe(3);
    expect(events).toHaveLength(3);
    expect(events.map((e) => [e.message, e.fingerprint, e.environment, e.level, e.extra])).toEqual(
      [
        [
          'agents.eval_failed',
          ['agents.eval_failed', 'sizing'],
          'ci',
          'error',
          { agent: 'sizing', run: '12873456123' },
        ],
        [
          'agents.eval_failed',
          ['agents.eval_failed', 'command'],
          'ci',
          'error',
          { agent: 'command', run: '12873456123' },
        ],
        [
          'agents.eval_failed',
          ['agents.eval_failed', 'setup'],
          'ci',
          'error',
          { agent: 'setup', run: '12873456123' },
        ],
      ],
    );
    // No text of a log, a prompt or an answer reaches Sentry.
    const sentText = JSON.stringify(events);
    expect(sentText).not.toContain('98765');
    expect(sentText).not.toContain('UNSAFE');
    expect(lines).toEqual(['Sent agents.eval_failed for sizing, command, setup.']);
  });

  it('sends nothing without a DSN, and says so', async () => {
    const { events, transport } = keptTransport();
    const lines: string[] = [];
    let loaded = false;
    const sent = await sendEvalAlerts(['sizing'], {
      env: { SENTRY_DSN: '  ', GITHUB_RUN_ID: '1' },
      load: () => {
        loaded = true;
        return load();
      },
      transport,
      write: (line) => lines.push(line),
    });
    expect(sent).toBe(0);
    expect(loaded).toBe(false);
    expect(events).toEqual([]);
    expect(lines[0]).toMatch(/^::notice::The repository secret SENTRY_DSN is not set/);
  });
});
