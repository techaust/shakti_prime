// The times and counts of "Is everything working?" and of the Tally page beside it, in one place
// (docs/runs/phase7/vs-settings-systems.md): each an assumption until the owner has seen it at
// work. The owner's own alert limits stand with their alerts and are used as they are. No contracts
// values, so browser code may read it.

import type { LOST_FOR_DAYS } from '@shakti/contracts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const LIMITS = {
  /** Something that went through so lately shows that a connection works. */
  provenFor: DAY,
  /** Messages with a wrong secret one after another, with none let in between: ours is wrong. */
  turnedAwayInARow: 3,
  /** How long what was lost is told of: the counts are read over the same days. */
  lostForDays: 3 satisfies typeof LOST_FOR_DAYS,
  /** So many turned away in those days are told of, though one was let in since. */
  turnedAwayLately: 3,
  /** How long each system may be silent and still be quiet rather than unknown. */
  quietFor: { whatsapp: 3 * DAY, calls: 3 * DAY, forms: 14 * DAY, voice: 14 * DAY },
  /** A shop closes Tally at night; closed for longer, somebody has to look. */
  tallyClosedFor: DAY,
  /** With changes to come from Tally, how long none may come before nobody can tell. */
  noRecordFor: DAY,
  /** A sending round runs every minute; the publisher tries an update again within the hour. */
  roundEvery: 15 * MINUTE,
  updateWaits: HOUR,
} as const;

/** The update that a WhatsApp message to a customer goes out by: while it waits, they have no answer. */
export const TO_CUSTOMERS = 'messaging.message.requested';
