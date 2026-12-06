import type { DeliveredEvent } from '@shakti/contracts';
import { logger } from '../log';
import { sentryAlertSink, type AlertSink } from '../observability/alerts';
import type { EventHandlerContext } from './events/registry';
import { handleNoticeEvent } from './notify/notify-event';

// G6's alert on a demotion (docs/runs/phase6/g6-phase6-exit.md point 6): when an action type goes
// back from Automatic to Needs approval by itself (`agents.autonomy.demoted`, from the nightly check
// or a person's undo), the owner is told through Sentry as well as every Executive through the
// notice centre. An Executive moving an action type down by hand is a person's act, already in the
// Activity log, and emits no such event, so it raises nothing.

/** An agent's role key or an action type, as the event catalogue's codes are written. */
const CODE = /^[a-z][a-z0-9_.:-]{0,79}$/;
const DEMOTION_CAUSES: ReadonlySet<string> = new Set(['unedited_share_low', 'reversed']);

/**
 * Reports `agents.demoted` once for the event: the agent, the action type, the cause and the
 * company's id, with the subject `<agent>:<actionType>:<entityId>` so repeats group into one
 * Sentry issue per action type and company. Ids and codes only: never a person, a name or a figure.
 * A payload that is not the catalogue's is logged and not reported. It never throws.
 */
export async function reportDemotion(event: DeliveredEvent, alerts: AlertSink): Promise<void> {
  try {
    const { agent, actionType, cause } = event.payload as Record<string, unknown>;
    if (
      typeof agent !== 'string' ||
      typeof actionType !== 'string' ||
      typeof cause !== 'string' ||
      !CODE.test(agent) ||
      !CODE.test(actionType) ||
      !DEMOTION_CAUSES.has(cause)
    ) {
      logger.log('warn', 'agents.demoted_unreadable', { eventId: event.id });
      return;
    }
    await alerts.report('agents.demoted', {
      subject: `${agent}:${actionType}:${String(event.entityId)}`,
      agent,
      actionType,
      cause,
      entityId: event.entityId,
    });
  } catch (error) {
    logger.log('warn', 'agents.demoted_not_reported', { eventId: event.id, error });
  }
}

/**
 * The worker of `agents.autonomy.demoted`: every Executive is told first, so a failed notice is
 * delivered again before anything is reported; then the alert.
 */
export async function notifyThenReportDemotion(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
  alerts: AlertSink = sentryAlertSink,
): Promise<void> {
  await handleNoticeEvent(event, ctx);
  await reportDemotion(event, alerts);
}
