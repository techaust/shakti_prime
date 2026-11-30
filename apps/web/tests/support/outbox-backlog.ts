import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';

// Events waiting ahead of a test's own, as earlier files leave them: the suites' commands run
// with no publisher, so their events stay in the outbox until something claims them.

/** Every row written here carries this aggregate type, so it is told apart from real events. */
const BACKLOG_AGGREGATE = 'test_outbox_backlog';

/**
 * Writes `count` due events of a type nobody listens to. With a payload of version 1
 * the publisher marks each delivered without sending it; with any other version it cannot be
 * delivered, so each fails at once, as a claim the queue refused would.
 */
export async function leaveEventsWaiting(
  count: number,
  payload: { v: number } = { v: 1 },
): Promise<void> {
  const ids = Array.from({ length: count }, () => newId());
  await asMigrator(
    (m) => m`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id,
                                        payload_json)
             select id, 1, 'admin.user.reactivated', ${BACKLOG_AGGREGATE}, id::text,
                    ${JSON.stringify(payload)}::text::jsonb
               from unnest(${ids}::uuid[]) as w(id)`,
  );
}
