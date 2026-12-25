import type {
  IntegrationHealthResponse,
  WebhookFailureCause,
  WebhookProvider,
  WebhookProviderHealth,
} from '@shakti/contracts';
import { PHASE2_ALERT_THRESHOLDS } from '../workers/phase2-alerts';
import { PHASE5_ALERT_THRESHOLDS } from '../workers/phase5-alerts';
import { LIMITS, TO_CUSTOMERS } from '../screens/connection-limits';
import { noRecordComes } from '../screens/tally-standing';

// "Is everything working?" (docs/runs/phase7/vs-settings-systems.md point 1 and its fix round): the
// one answer, the list of what to do and how each connection stands, worked out from Integration
// health's own read. Yes is earned: `PROOFS` says per system what shows each answer, and a system
// that shows none of them cannot be told. Pure; the health check's own states and the owner's alert
// limits (`PHASE2_ALERT_THRESHOLDS`, `PHASE5_ALERT_THRESHOLDS`) are used as they are, and the limits
// that are this page's own stand in `LIMITS`. What was lost is named too, though it works again: a line
// that asks a person to fetch it changes no answer.

const MINUTE = 60_000;

/** The connections the page lists, in its order. */
export const CONNECTIONS = [
  'whatsapp',
  'facebook_forms',
  'google_forms',
  'calls',
  'voice',
  'tally',
  /** What the system passes on in the background: the outbox. */
  'updates',
  /** The database's scheduled tasks. */
  'upkeep',
] as const;
export type Connection = (typeof CONNECTIONS)[number];

/** The two that are the system's own: with only these there is nothing connected to speak of. */
const OWN: ReadonlySet<Connection> = new Set(['updates', 'upkeep']);

/** The systems that send each connection its messages. */
export const PROVIDERS_OF: Readonly<Partial<Record<Connection, readonly WebhookProvider[]>>> = {
  whatsapp: ['meta_whatsapp'],
  facebook_forms: ['meta_leadgen'],
  google_forms: ['google_leadform'],
  calls: ['exotel_status', 'exotel_incoming'],
  voice: ['livekit'],
};

/** What needs a person, by the key of its sentence and its button. */
export type ConnectionProblem =
  /** It worked, and the server no longer holds its settings. */
  | 'settings_missing'
  /** Its last messages were turned away at their check: the secret does not match. */
  | 'turned_away'
  /** Many were turned away in the last days, though one was let in since. */
  | 'turned_away_lately'
  /** Messages or calls came to a number no company has here, or two have, so nobody saw them. */
  | 'number_unknown'
  | 'number_shared'
  /** Calls came in that do not say which number was called. */
  | 'call_unreadable'
  /** Leads wait: nobody connected their form, its questions are not matched, or Facebook refuses. */
  | 'form_not_connected'
  | 'form_not_matched'
  | 'page_access'
  /** Messages from the other system failed: Process again. */
  | 'not_handled'
  /** Its messages have waited longer than the owner's alert allows. */
  | 'waited_too_long'
  /** Meta rates a company's number Low. */
  | 'number_quality_low'
  /** The day's WhatsApp conversations are near Meta's limit. */
  | 'budget_nearly_full'
  /** WhatsApp messages did not reach their customers in the last days. */
  | 'messages_failed'
  /** A Tally computer has stopped answering, has never answered, or reads no company. */
  | 'computer_silent'
  | 'computer_never_heard'
  | 'computer_not_linked'
  /** The computer answers but does not read a company as it should. */
  | 'company_problem'
  /** Tally itself has been closed there for a day. */
  | 'tally_closed_long'
  /** Records the computer could not send and set aside. */
  | 'records_set_aside'
  /** Too much waits on the computer to be sent. */
  | 'computer_backlog'
  /** Its last change to a newer version failed. */
  | 'update_failed'
  /** Messages to customers have waited an hour to go out, or were held back after their tries. */
  | 'messages_waiting'
  | 'messages_held'
  /** Updates were held back after their tries: Send again. */
  | 'updates_held'
  /** Updates have waited an hour, though a round runs every minute. */
  | 'updates_stuck'
  /** A scheduled task failed, is stuck, is late, is switched off or is missing. */
  | 'task_not_run';

/** The health check itself did not answer. */
const NOT_READ = 'not_read';
/** Nothing in the table shows anything: never a Yes. */
const NO_PROOF = 'no_proof';

/** What shows that a connection works, is rightly quiet, cannot be told or is not set up. */
export type Standing =
  | 'no_settings'
  | 'no_number'
  | 'no_form'
  | 'no_computer'
  | 'store_unread'
  | 'never_heard'
  | 'not_handled_yet'
  | 'silent_too_long'
  | 'talks_unheard'
  | 'computer_late'
  | 'tally_not_known'
  | 'no_records'
  | 'no_round'
  | 'round_sent_nothing'
  | 'no_result'
  | 'message_handled'
  | 'computer_answers'
  | 'round_done'
  | 'tasks_done'
  | 'quiet_lately'
  | 'stopped_by_person'
  | 'tally_closed'
  | 'not_due_yet'
  | typeof NOT_READ
  | typeof NO_PROOF;

/** One line of "What to do". */
export interface ConnectionTask {
  connection: Connection;
  problem: ConnectionProblem;
  /** How many, or null where the read holds no true count. */
  count: number | null;
  /** The company it is in, when it is one company's. */
  entityId: number | null;
  /** The Tally computer it is about. */
  computer: { id: string; name: string } | null;
  /** The companies whose records do not come in. */
  companies: number[];
  /** Since when, where the read knows. */
  since: string | null;
  /** What Process again or Send again may put back, of what this request may act on. */
  again: string[];
  /** False when this request may not act on any of them: the note stands there. */
  canAct: boolean;
}

/** How a connection stands. What is not set up is not counted. */
export type ConnectionState = 'works' | 'needs_person' | 'quiet' | 'cannot_tell' | 'not_set_up';

export interface ConnectionRow {
  connection: Connection;
  state: ConnectionState;
  /** What shows it. */
  reason: ConnectionProblem | Standing;
  /** When: the last thing that went through, or since when it is as it is; null when not known. */
  at: string | null;
  /** The companies it holds for, where it is not so for each of them. */
  companies: number[];
  /** The last 24 hours as counted; null where nothing is counted, or it could not be read. */
  last24h: { received: number; failed: number; refused: number | null } | null;
}

export interface ConnectionsVerdict {
  /**
   * `yes` when every connection that is set up works or is rightly quiet; `no` when a person is
   * needed; `unknown` when it cannot be told of one; `none` when no other system is connected.
   */
  answer: 'yes' | 'no' | 'unknown' | 'none';
  checkedAt: string | null;
  /** The connections set up, which the answer is out of. */
  total: number;
  /** The connections by how they stand, for the answer to name. */
  named: Record<ConnectionState, Connection[]>;
  tasks: ConnectionTask[];
  /** Among the tasks is something that was lost at a connection that works again. */
  lost: boolean;
  rows: ConnectionRow[];
}

type Health = IntegrationHealthResponse;
type Connector = Health['connectors'][number];

/** What the rules read: the health check's answer and its moment. */
interface World {
  health: Health;
  now: number;
}

/**
 * A rule that asks a person to act, with everything it asks. `needs_person` is the connection's
 * answer as well; `was_lost` only names what has to be fetched, and leaves the answer to the others.
 */
interface NeedsPerson {
  answer: 'needs_person' | 'was_lost';
  id: ConnectionProblem;
  tasks: (world: World) => ConnectionTask[];
}
/** A rule that shows one of the other answers, with when; undefined where it shows nothing. */
interface Shows {
  answer: Exclude<ConnectionState, 'needs_person'>;
  id: Standing;
  shows: (world: World) => { at: string | null; companies?: number[] } | undefined;
}
export type Rule = NeedsPerson | Shows;

const age = (world: World, at: string) => world.now - Date.parse(at);
const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b);
const known = (times: readonly (string | null)[]) => times.filter((t) => t !== null).sort(byTime);
const latest = (times: readonly (string | null)[]) => known(times).at(-1) ?? null;
const earliest = (times: readonly (string | null)[]) => known(times)[0] ?? null;
const when = (holds: boolean, at: string | null) => (holds ? { at } : undefined);

const task = (
  connection: Connection,
  problem: ConnectionProblem,
  more: Partial<Omit<ConnectionTask, 'connection' | 'problem'>> = {},
): ConnectionTask => ({
  connection,
  problem,
  count: null,
  entityId: null,
  computer: null,
  companies: [],
  since: null,
  again: [],
  canAct: true,
  ...more,
});

// The systems that send messages -----------------------------------------------------------------

const senders = (world: World, connection: Connection): WebhookProviderHealth[] =>
  world.health.webhooks.providers.filter((p) => PROVIDERS_OF[connection]?.includes(p.provider));
/** Those this server can hear: a sender without its settings is not expected to be heard. */
const heard = (world: World, connection: Connection) =>
  senders(world, connection).filter((p) => p.configured);

const within = (world: World, at: string | null, limit: number) =>
  at !== null && age(world, at) < limit;

/** The messages turned away over a wrong secret since the last one was let in. */
const turnedAway = (p: WebhookProviderHealth) => {
  const letIn = p.lastReceivedAt;
  return p.refusedAt.filter((t) => letIn === null || byTime(t, letIn) > 0);
};

/** The messages of one cause: those that failed, whatever their age, or that reached nobody lately. */
function failedFor(
  connection: Connection,
  id: ConnectionProblem,
  cause: WebhookFailureCause,
): NeedsPerson {
  return {
    answer: 'needs_person',
    id,
    tasks: (world) => {
      const failures = senders(world, connection).flatMap((p) =>
        p.failures.filter((f) => f.cause === cause),
      );
      if (failures.length === 0) return [];
      const again = failures.flatMap((f) => f.again);
      return [
        task(connection, id, {
          count: failures.reduce((n, f) => n + f.count, 0),
          since: earliest(failures.map((f) => f.oldestAt)),
          again,
          canAct: again.length > 0,
        }),
      ];
    },
  };
}

/** Whether the last messages were turned away one after another, as over a secret that is wrong. */
const refusing = (p: WebhookProviderHealth) => turnedAway(p).length >= LIMITS.turnedAwayInARow;

/** What asks for a person at every system that sends messages. */
const messagesAsk = (connection: Connection): Rule[] => [
  {
    answer: 'needs_person',
    id: 'settings_missing',
    tasks: (world) => {
      // Something came in from it once, so it was set up, and its route is shut now.
      const lost = senders(world, connection).filter(
        (p) => !p.configured && p.lastReceivedAt !== null,
      );
      return lost.length === 0
        ? []
        : [
            task(connection, 'settings_missing', {
              since: latest(lost.map((p) => p.lastReceivedAt)),
            }),
          ];
    },
  },
  {
    answer: 'needs_person',
    id: 'turned_away',
    tasks: (world) => {
      const runs = heard(world, connection).filter(refusing).map(turnedAway);
      return runs.length === 0
        ? []
        : [task(connection, 'turned_away', { since: earliest(runs.flat()) })];
    },
  },
  {
    answer: 'was_lost',
    id: 'turned_away_lately',
    tasks: (world) => {
      const some = heard(world, connection).filter(
        (p) => p.turnedAwayLately >= LIMITS.turnedAwayLately && !refusing(p),
      );
      return some.length === 0
        ? []
        : [
            task(connection, 'turned_away_lately', {
              count: some.reduce((n, p) => n + p.turnedAwayLately, 0),
              since: latest(some.flatMap((p) => p.refusedAt)),
            }),
          ];
    },
  },
  failedFor(connection, 'not_handled', 'other'),
  {
    answer: 'needs_person',
    id: 'waited_too_long',
    tasks: (world) => {
      const late = senders(world, connection).filter(
        (p) =>
          p.oldestWaitingAt !== null &&
          age(world, p.oldestWaitingAt) >=
            PHASE2_ALERT_THRESHOLDS.webhookOldestWaitingMinutes * MINUTE,
      );
      return late.length === 0
        ? []
        : [
            task(connection, 'waited_too_long', {
              count: late.reduce((n, p) => n + p.waiting, 0),
              since: earliest(late.map((p) => p.oldestWaitingAt)),
            }),
          ];
    },
  },
];

const noSettings = (connection: Connection): Shows => ({
  answer: 'not_set_up',
  id: 'no_settings',
  shows: (world) => when(heard(world, connection).length === 0, null),
});

/**
 * What the messages themselves show. A connection with two senders (the calls made and the calls
 * coming in) works only as far as both are heard from, so one that was never heard is not hidden
 * behind the other.
 */
const messagesShow = (
  connection: Connection,
  quietFor: number,
  first: readonly Rule[] = [],
): Rule[] => [
  {
    answer: 'cannot_tell',
    id: 'store_unread',
    shows: ({ health }) =>
      when(
        health.unread.includes('refused') ||
          (connection === 'whatsapp' && health.unread.includes('messaging')),
        null,
      ),
  },
  ...first,
  {
    answer: 'cannot_tell',
    id: 'never_heard',
    shows: (world) =>
      when(
        heard(world, connection).some((p) => p.lastReceivedAt === null),
        null,
      ),
  },
  {
    answer: 'cannot_tell',
    id: 'not_handled_yet',
    shows: (world) => {
      const open = heard(world, connection).filter(
        (p) =>
          p.lastProcessedAt === null ||
          (within(world, p.lastReceivedAt, LIMITS.provenFor) &&
            !within(world, p.lastProcessedAt, LIMITS.provenFor)),
      );
      return when(open.length > 0, latest(open.map((p) => p.lastReceivedAt)));
    },
  },
  {
    answer: 'cannot_tell',
    id: 'silent_too_long',
    shows: (world) => {
      const silent = heard(world, connection).filter(
        (p) => !within(world, p.lastReceivedAt, quietFor),
      );
      return when(silent.length > 0, earliest(silent.map((p) => p.lastReceivedAt)));
    },
  },
  {
    answer: 'works',
    id: 'message_handled',
    shows: (world) => {
      const last = latest(heard(world, connection).map((p) => p.lastProcessedAt));
      return when(within(world, last, LIMITS.provenFor), last);
    },
  },
  {
    answer: 'quiet',
    id: 'quiet_lately',
    shows: (world) => {
      const last = latest(heard(world, connection).map((p) => p.lastReceivedAt));
      return when(within(world, last, quietFor), last);
    },
  },
];

const noForm = (connection: Connection): Shows => ({
  answer: 'not_set_up',
  id: 'no_form',
  shows: (world) =>
    when(
      senders(world, connection).every((p) => p.forms === 0 && p.waiting === 0),
      null,
    ),
});

const formRules = (connection: 'facebook_forms' | 'google_forms'): Rule[] => [
  failedFor(connection, 'form_not_connected', 'form_not_connected'),
  failedFor(connection, 'form_not_matched', 'form_not_matched'),
  failedFor(connection, 'page_access', 'page_access'),
  ...messagesAsk(connection),
  noSettings(connection),
  noForm(connection),
  ...messagesShow(connection, LIMITS.quietFor.forms),
];

// Tally ------------------------------------------------------------------------------------------

/** One Tally computer with every company it reads: a connector has one row for each. */
interface Computer {
  id: string;
  name: string;
  health: Connector['health'];
  lastHeartbeatAt: string | null;
  rows: Connector[];
}

function computers({ health }: World): Computer[] {
  const linked = [...new Set(health.connectors.map((c) => c.connectorId))].flatMap((id) => {
    const rows = health.connectors.filter((c) => c.connectorId === id);
    const [own] = rows;
    return own === undefined
      ? []
      : [{ id, name: own.name, health: own.health, lastHeartbeatAt: own.lastHeartbeatAt, rows }];
  });
  const unlinked = health.unlinkedConnectors.map((c) => ({
    id: c.connectorId,
    name: c.name,
    health: c.health,
    lastHeartbeatAt: c.lastHeartbeatAt,
    rows: [],
  }));
  return [...linked, ...unlinked];
}

const answers = (c: Computer) => c.health === 'ok' || c.health === 'late';
const companiesOf = (rows: readonly Connector[]) => [...new Set(rows.map((r) => r.entityId))];

/** A rule over each computer; what a silent one last said of itself is no longer asked. */
const perComputer = (
  id: ConnectionProblem,
  of: (c: Computer, world: World) => Partial<ConnectionTask> | undefined,
): NeedsPerson => ({
  answer: 'needs_person',
  id,
  tasks: (world) =>
    computers(world).flatMap((c) => {
      const more = of(c, world);
      return more === undefined
        ? []
        : [task('tally', id, { computer: { id: c.id, name: c.name }, ...more })];
    }),
});

const TALLY: Rule[] = [
  perComputer('computer_silent', (c) =>
    c.health === 'silent'
      ? { companies: companiesOf(c.rows), since: c.lastHeartbeatAt }
      : undefined,
  ),
  perComputer('computer_never_heard', (c) => (c.health === 'never_seen' ? {} : undefined)),
  perComputer('computer_not_linked', (c) => (answers(c) && c.rows.length === 0 ? {} : undefined)),
  {
    answer: 'needs_person',
    id: 'company_problem',
    tasks: (world) =>
      computers(world)
        .filter(answers)
        .flatMap((c) =>
          c.rows
            .filter((r) => r.problem !== null)
            .map((r) =>
              task('tally', 'company_problem', {
                computer: { id: c.id, name: c.name },
                entityId: r.entityId,
              }),
            ),
        ),
  },
  perComputer('tally_closed_long', (c, world) => {
    const closed = c.rows.filter(
      (r) => r.unreachableSince !== null && age(world, r.unreachableSince) >= LIMITS.tallyClosedFor,
    );
    return answers(c) && closed.length > 0
      ? {
          companies: companiesOf(closed),
          since: earliest(closed.map((r) => r.unreachableSince)),
        }
      : undefined;
  }),
  perComputer('records_set_aside', (c) => {
    const held = c.rows[0]?.heldRows ?? 0;
    return answers(c) && held > 0 ? { count: held } : undefined;
  }),
  perComputer('computer_backlog', (c) => {
    const waits = c.rows[0]?.queueDepth ?? 0;
    return answers(c) && waits >= PHASE5_ALERT_THRESHOLDS.connectorBacklogRows
      ? { count: waits }
      : undefined;
  }),
  perComputer('update_failed', (c) => {
    const failed = c.rows[0]?.updateFailed ?? null;
    return answers(c) && failed !== null ? { since: failed.reportedAt } : undefined;
  }),
  {
    answer: 'not_set_up',
    id: 'no_computer',
    shows: (world) => when(computers(world).length === 0, null),
  },
  {
    answer: 'cannot_tell',
    id: 'computer_late',
    shows: (world) => {
      const late = computers(world).filter((c) => c.health === 'late');
      return when(late.length > 0, earliest(late.map((c) => c.lastHeartbeatAt)));
    },
  },
  {
    answer: 'cannot_tell',
    id: 'tally_not_known',
    shows: ({ health }) => {
      const unsaid = health.connectors.filter(
        (c) => c.reachable === null || (c.reachable && c.lag === null),
      );
      return when(unsaid.length > 0, latest(unsaid.map((c) => c.lastHeartbeatAt)));
    },
  },
  {
    answer: 'cannot_tell',
    id: 'no_records',
    shows: ({ health, now }) => {
      const waits = health.connectors.filter((c) => c.reachable === true && noRecordComes(c, now));
      return waits.length === 0
        ? undefined
        : { at: earliest(waits.map((c) => c.lastBatchAt)), companies: companiesOf(waits) };
    },
  },
  {
    answer: 'quiet',
    id: 'tally_closed',
    shows: ({ health }) => {
      const closed = health.connectors.filter((c) => c.reachable === false);
      return closed.length === 0
        ? undefined
        : {
            at: earliest(closed.map((c) => c.unreachableSince)),
            companies: companiesOf(closed),
          };
    },
  },
  {
    answer: 'works',
    id: 'computer_answers',
    shows: ({ health }) =>
      when(
        health.connectors.length > 0 &&
          health.connectors.every((c) => c.health === 'ok' && c.reachable === true),
        latest(health.connectors.map((c) => c.lastHeartbeatAt)),
      ),
  },
];

// The system's own -------------------------------------------------------------------------------

// A message to a customer is told of at WhatsApp, and not among the updates between screens.
const toCustomers = (health: Health) => health.outbox.byType.find((t) => t.type === TO_CUSTOMERS);
const waitsTooLong = (world: World, oldest: string | null) =>
  oldest !== null && age(world, oldest) >= LIMITS.updateWaits;

/** The updates of some kinds that were held back after their tries, for Send again. */
function heldBack(
  connection: Connection,
  id: 'updates_held' | 'messages_held',
  count: number,
  { deadLetters }: Health,
  ofThese: (type: string) => boolean,
): ConnectionTask[] {
  if (count <= 0) return [];
  const listed = deadLetters.items.filter((i) => ofThese(i.type));
  return [
    task(connection, id, {
      count,
      // The list holds the newest only: with more behind it, the oldest is not known.
      since: listed.length < count ? null : earliest(listed.map((i) => i.deadLetteredAt)),
      again: listed.map((i) => i.eventId),
    }),
  ];
}

const UPDATES: Rule[] = [
  {
    answer: 'needs_person',
    id: 'updates_held',
    tasks: ({ health }) => {
      const count = health.deadLetters.total - (toCustomers(health)?.deadLettered ?? 0);
      return heldBack('updates', 'updates_held', count, health, (type) => type !== TO_CUSTOMERS);
    },
  },
  {
    answer: 'needs_person',
    id: 'updates_stuck',
    tasks: (world) => {
      const stuck = world.health.outbox.byType.filter(
        (t) => t.type !== TO_CUSTOMERS && waitsTooLong(world, t.oldestPendingAt),
      );
      return stuck.length === 0
        ? []
        : [
            // How many of them are late is not in the read, only how many wait, so no number.
            task('updates', 'updates_stuck', {
              since: earliest(stuck.map((t) => t.oldestPendingAt)),
            }),
          ];
    },
  },
  {
    answer: 'cannot_tell',
    id: 'store_unread',
    shows: ({ health }) =>
      when(
        health.unread.includes('publisher_run') || health.unread.includes('delivery_check'),
        null,
      ),
  },
  {
    answer: 'cannot_tell',
    id: 'no_round',
    shows: (world) => {
      const at = world.health.outbox.lastPublisherRun?.at ?? null;
      return when(at === null || age(world, at) > LIMITS.roundEvery, at);
    },
  },
  {
    answer: 'cannot_tell',
    id: 'round_sent_nothing',
    shows: ({ health }) => {
      const run = health.outbox.lastPublisherRun;
      return run?.published === 0 && run.failed + run.deadLettered > 0 ? { at: run.at } : undefined;
    },
  },
  {
    answer: 'works',
    id: 'round_done',
    shows: ({ health }) => {
      const at = health.outbox.lastPublisherRun?.at ?? null;
      return when(at !== null, at);
    },
  },
];

const FINE_JOBS: ReadonlySet<string> = new Set(['ok', 'running', 'waiting']);

const UPKEEP: Rule[] = [
  {
    answer: 'needs_person',
    id: 'task_not_run',
    tasks: ({ health }) => {
      // The states the hourly jobs check tells the owner of (`runJobsCheck`).
      const bad = health.jobs.filter((j) => !FINE_JOBS.has(j.state));
      return bad.length === 0
        ? []
        : [
            task('upkeep', 'task_not_run', {
              count: bad.length,
              since: earliest(bad.map((j) => j.lastRunAt)),
            }),
          ];
    },
  },
  {
    answer: 'cannot_tell',
    id: 'no_result',
    shows: ({ health }) =>
      when(
        !health.jobs.some((j) => j.state === 'ok') &&
          !(health.jobs.length > 0 && health.jobs.every((j) => j.state === 'waiting')),
        null,
      ),
  },
  {
    answer: 'quiet',
    id: 'not_due_yet',
    shows: ({ health }) =>
      when(
        health.jobs.every((j) => j.state === 'waiting'),
        null,
      ),
  },
  {
    answer: 'works',
    id: 'tasks_done',
    shows: ({ health }) => {
      const done = health.jobs.filter((j) => j.state === 'ok');
      return when(done.length > 0, latest(done.map((j) => j.lastFinishedAt)));
    },
  },
];

/**
 * What proves each answer, per system. The first rule that holds is the row's; every rule that asks
 * for a person, or names what was lost, puts its line on the list. Where none holds the answer is `cannot_tell`
 * (`no_proof`), so a state nobody thought of is never a Yes. `connections.test.ts` walks every rule.
 */
export const PROOFS: Readonly<Record<Connection, readonly Rule[]>> = {
  whatsapp: [
    ...messagesAsk('whatsapp'),
    failedFor('whatsapp', 'number_unknown', 'number_unknown'),
    {
      answer: 'needs_person',
      id: 'messages_waiting',
      tasks: (world) => {
        const oldest = toCustomers(world.health)?.oldestPendingAt ?? null;
        return waitsTooLong(world, oldest)
          ? [task('whatsapp', 'messages_waiting', { since: oldest })]
          : [];
      },
    },
    {
      answer: 'needs_person',
      id: 'messages_held',
      tasks: ({ health }) =>
        heldBack(
          'whatsapp',
          'messages_held',
          toCustomers(health)?.deadLettered ?? 0,
          health,
          (type) => type === TO_CUSTOMERS,
        ),
    },
    {
      answer: 'needs_person',
      id: 'number_quality_low',
      tasks: ({ health }) =>
        health.whatsapp
          .filter((n) => n.quality === PHASE2_ALERT_THRESHOLDS.whatsappQualityLow)
          .map((n) =>
            task('whatsapp', 'number_quality_low', { entityId: n.entityId, since: n.updatedAt }),
          ),
    },
    {
      answer: 'needs_person',
      id: 'budget_nearly_full',
      tasks: ({ health: { whatsappBudget: b } }) =>
        b.limit > 0 && b.used >= b.limit * PHASE2_ALERT_THRESHOLDS.whatsappBudgetShare
          ? [task('whatsapp', 'budget_nearly_full')]
          : [],
    },
    {
      answer: 'needs_person',
      id: 'messages_failed',
      tasks: ({ health: { whatsappBudget: b } }) =>
        b.failed > 0 ? [task('whatsapp', 'messages_failed', { count: b.failed })] : [],
    },
    {
      answer: 'not_set_up',
      id: 'no_number',
      shows: ({ health }) => when(health.whatsapp.length === 0, null),
    },
    noSettings('whatsapp'),
    ...messagesShow('whatsapp', LIMITS.quietFor.whatsapp),
  ],
  facebook_forms: formRules('facebook_forms'),
  google_forms: formRules('google_forms'),
  calls: [
    ...messagesAsk('calls'),
    failedFor('calls', 'number_unknown', 'number_unknown'),
    failedFor('calls', 'number_shared', 'number_shared'),
    failedFor('calls', 'call_unreadable', 'call_unreadable'),
    noSettings('calls'),
    ...messagesShow('calls', LIMITS.quietFor.calls),
  ],
  voice: [
    ...messagesAsk('voice'),
    noSettings('voice'),
    {
      answer: 'quiet',
      id: 'stopped_by_person',
      shows: ({ health }) => when(health.voiceStoppedAt !== null, health.voiceStoppedAt),
    },
    ...messagesShow('voice', LIMITS.quietFor.voice, [
      {
        answer: 'cannot_tell',
        id: 'talks_unheard',
        shows: (world) => {
          const last = latest(heard(world, 'voice').map((p) => p.lastReceivedAt));
          return when(
            world.health.aiSpend.voice.talksToday > 0 && !within(world, last, LIMITS.provenFor),
            last,
          );
        },
      },
    ]),
  ],
  tally: TALLY,
  updates: UPDATES,
  upkeep: UPKEEP,
};

/** The last day's counts of a system that sends messages; the others are not counted by the day. */
function lastDayOf(world: World, connection: Connection): ConnectionRow['last24h'] {
  if (PROVIDERS_OF[connection] === undefined) return null;
  const counted = senders(world, connection);
  const sum = (of: (p: WebhookProviderHealth) => number) => counted.reduce((n, p) => n + of(p), 0);
  return {
    received: sum((p) => p.received24h),
    failed: sum((p) => p.failed24h),
    refused: world.health.unread.includes('refused') ? null : sum((p) => p.refused24h),
  };
}

/** How one connection stands, by the first of its rules that holds, with everything it asks. */
function judge(
  world: World,
  connection: Connection,
): { row: ConnectionRow; tasks: ConnectionTask[] } {
  const last24h = lastDayOf(world, connection);
  const rules = PROOFS[connection];
  const asked = (answer: NeedsPerson['answer']) =>
    rules.flatMap((r) => ('tasks' in r && r.answer === answer ? r.tasks(world) : []));
  const needed = asked('needs_person');
  const tasks = [...needed, ...asked('was_lost')];
  const [first] = needed;
  if (first !== undefined) {
    const { problem: reason, since: at, companies } = first;
    return { row: { connection, state: 'needs_person', reason, at, companies, last24h }, tasks };
  }
  for (const rule of rules) {
    if ('tasks' in rule) continue;
    const shown = rule.shows(world);
    if (shown !== undefined) {
      const { at, companies = [] } = shown;
      const row = { connection, state: rule.answer, reason: rule.id, at, companies, last24h };
      return { row, tasks };
    }
  }
  return {
    row: { connection, state: 'cannot_tell', reason: NO_PROOF, at: null, companies: [], last24h },
    tasks,
  };
}

/**
 * The answer over Integration health's read, or over none (`null`: the whole read failed, and
 * nothing is known of any connection).
 */
export function connectionsVerdict(health: Health | null): ConnectionsVerdict {
  const judged = CONNECTIONS.map((connection) =>
    health === null
      ? {
          row: {
            connection,
            state: 'cannot_tell',
            reason: NOT_READ,
            at: null,
            companies: [],
            last24h: null,
          } satisfies ConnectionRow,
          tasks: [],
        }
      : judge({ health, now: Date.parse(health.generatedAt) }, connection),
  );
  const rows: ConnectionRow[] = judged.map((j) => j.row);
  const of = (state: ConnectionState) =>
    rows.filter((r) => r.state === state).map((r) => r.connection);
  const named = {
    works: of('works'),
    needs_person: of('needs_person'),
    quiet: of('quiet'),
    cannot_tell: of('cannot_tell'),
    not_set_up: of('not_set_up'),
  };
  // What has stopped comes before what was never set to work.
  const all = judged.flatMap((j) => j.tasks);
  const tally = all.filter((t) => t.connection === 'tally');
  const silent = (t: ConnectionTask) => t.problem === 'computer_silent';
  return {
    answer:
      named.needs_person.length > 0
        ? 'no'
        : named.cannot_tell.length > 0
          ? 'unknown'
          : [...named.works, ...named.quiet].every((c) => OWN.has(c))
            ? 'none'
            : 'yes',
    checkedAt: health?.generatedAt ?? null,
    total: rows.length - named.not_set_up.length,
    named,
    lost: all.some((t) => t.problem === 'turned_away_lately'),
    tasks: [
      ...tally.filter(silent),
      ...tally.filter((t) => !silent(t)),
      ...all.filter((t) => t.connection !== 'tally'),
    ],
    rows,
  };
}
