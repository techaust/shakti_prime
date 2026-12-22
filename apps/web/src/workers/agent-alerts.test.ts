import { EVENT_VERSION, newId, type DeliveredEvent } from '@shakti/contracts';
import { memoryKeyValue } from '@shakti/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAlertSink, type AlertSink } from '../observability/alerts';
import type { EventHandlerContext } from './events/registry';

const notices = vi.hoisted(() => ({ calls: [] as string[], fail: false }));
vi.mock('./notify/notify-event', () => ({
  handleNoticeEvent: (event: DeliveredEvent) => {
    notices.calls.push(event.id);
    return notices.fail ? Promise.reject(new Error('the notice failed')) : Promise.resolve();
  },
}));

const { notifyThenReportDemotion, reportDemotion } = await import('./agent-alerts');

function demoted(over: Record<string, unknown> = {}, entityId = 3): DeliveredEvent {
  return {
    id: newId(),
    sequence: '41',
    type: 'agents.autonomy.demoted',
    entityId,
    aggregateType: 'agent_config',
    aggregateId: newId(),
    payload: {
      v: EVENT_VERSION,
      agent: 'agent:sizing',
      actionType: 'sales.quote.create',
      cause: 'reversed',
      ...over,
    },
  };
}

const ctx = {
  principal: {} as EventHandlerContext['principal'],
  keyValue: memoryKeyValue(),
  requestId: 'r',
  now: new Date('2026-12-05T00:00:00.000Z'),
  startedAt: 0,
} satisfies EventHandlerContext;

beforeEach(() => {
  notices.calls = [];
  notices.fail = false;
});

describe('the demotion alert (G6 point 6)', () => {
  it('reports agents.demoted once per event, with ids and codes only', async () => {
    const alerts = memoryAlertSink();
    await reportDemotion(demoted(), alerts);
    await reportDemotion(demoted({ cause: 'unedited_share_low' }, 1), alerts);
    expect(alerts.alerts).toEqual([
      {
        name: 'agents.demoted',
        fields: {
          subject: 'agent:sizing:sales.quote.create:3',
          agent: 'agent:sizing',
          actionType: 'sales.quote.create',
          cause: 'reversed',
          entityId: 3,
        },
      },
      {
        name: 'agents.demoted',
        fields: {
          subject: 'agent:sizing:sales.quote.create:1',
          agent: 'agent:sizing',
          actionType: 'sales.quote.create',
          cause: 'unedited_share_low',
          entityId: 1,
        },
      },
    ]);
  });

  it('carries nothing personal, even when the payload holds more than the catalogue’s', async () => {
    const alerts = memoryAlertSink();
    await reportDemotion(
      demoted({ personName: 'Ramesh Kumar', personId: newId(), share: 0.5 }),
      alerts,
    );
    expect(Object.keys(alerts.alerts[0]?.fields ?? {}).sort()).toEqual(
      ['actionType', 'agent', 'cause', 'entityId', 'subject'].sort(),
    );
    expect(JSON.stringify(alerts.alerts)).not.toContain('Ramesh');
  });

  it('reports nothing for a payload that is not the catalogue’s', async () => {
    const alerts = memoryAlertSink();
    await reportDemotion(demoted({ agent: 'Ramesh Kumar' }), alerts);
    await reportDemotion(demoted({ cause: 'by_hand' }), alerts);
    await reportDemotion(demoted({ actionType: 7 }), alerts);
    expect(alerts.alerts).toEqual([]);
  });

  it('never throws, even when the sink does', async () => {
    const failing: AlertSink = { report: () => Promise.reject(new Error('down')) };
    await expect(reportDemotion(demoted(), failing)).resolves.toBeUndefined();
  });

  it('tells every Executive first, then reports; a failed notice reports nothing and is delivered again', async () => {
    const alerts = memoryAlertSink();
    const event = demoted();
    await notifyThenReportDemotion(event, ctx, alerts);
    expect(notices.calls).toEqual([event.id]);
    expect(alerts.alerts.map((a) => a.name)).toEqual(['agents.demoted']);

    notices.fail = true;
    const again = memoryAlertSink();
    await expect(notifyThenReportDemotion(demoted(), ctx, again)).rejects.toThrow(
      'the notice failed',
    );
    expect(again.alerts).toEqual([]);
  });
});
