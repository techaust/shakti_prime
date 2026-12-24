import type { IntegrationHealthResponse, WebhookProvider } from '@shakti/contracts';
import { PHASE2_ALERT_THRESHOLDS } from '../workers/phase2-alerts';
import { PHASE5_ALERT_THRESHOLDS } from '../workers/phase5-alerts';

// "Is everything working?" (docs/runs/phase7/vs-settings-systems.md point 1): the one answer, the
// list of what to do and the state of each connection, worked out from Integration health's own
// read. Pure, and with no limit of its own: a scheduled task's state and a Tally computer's health
// are the health check's, and the others are the owner's alerts' (`PHASE2_ALERT_THRESHOLDS`,
// `PHASE5_ALERT_THRESHOLDS`).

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

/** The systems that send each connection its messages. */
export const PROVIDERS_OF: Readonly<Partial<Record<Connection, readonly WebhookProvider[]>>> = {
  whatsapp: ['meta_whatsapp'],
  facebook_forms: ['meta_leadgen'],
  google_forms: ['google_leadform'],
  calls: ['exotel_status', 'exotel_incoming'],
  voice: ['livekit'],
};

/** Why a lead form's message was set aside until its source is finished on Lead sources. */
export const SOURCE_UNFINISHED: ReadonlySet<string> = new Set([
  'form_unmapped',
  'form_map_incomplete',
  'page_token_missing',
  'page_token_refused',
]);

/** What needs a person, by the key of its sentence and its button. */
export type ConnectionProblem =
  /** A lead source is not finished: messages wait until it is. */
  | 'source_unfinished'
  /** Messages from the other system failed: Process again. */
  | 'deliveries_failed'
  /** Its messages have waited longer than the owner's alert allows. */
  | 'deliveries_stuck'
  /** Meta rates a company's number Low. */
  | 'number_quality_low'
  /** The day's WhatsApp conversations are near Meta's limit. */
  | 'budget_nearly_full'
  /** WhatsApp messages did not reach their customers in the last day. */
  | 'messages_failed'
  /** A Tally computer has stopped answering, or has never answered. */
  | 'computer_silent'
  | 'computer_never_heard'
  /** The computer answers but does not read a company as it should. */
  | 'company_problem'
  /** Its last change to a newer version failed. */
  | 'update_failed'
  /** Too much waits on the computer to be sent. */
  | 'computer_backlog'
  /** Updates were held back after their tries: Send again. */
  | 'updates_held'
  /** A scheduled task failed, is stuck, is late, is switched off or is missing. */
  | 'task_not_run';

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
  /** The companies a silent computer reads, whose records do not come in. */
  companies: number[];
  /** When a silent computer was last heard from. */
  since: string | null;
  /** False when this request may not act on any of them (`canProcessAgain`): the note stands there. */
  canAct: boolean;
}

/**
 * Where a connection stands: `needs_person` before `unread`, since what is known to be wrong stays
 * wrong; `quiet` when it works as far as anyone can tell but nothing came in the last 24 hours;
 * `not_set_up` when no number or no computer is there, which the answer does not count.
 */
export type ConnectionState = 'working' | 'quiet' | 'needs_person' | 'unread' | 'not_set_up';

export interface ConnectionRow {
  connection: Connection;
  state: ConnectionState;
  /** The last 24 hours as counted; null where nothing is counted, or it could not be read. */
  last24h: { received: number; failed: number; refused: number | null } | null;
  /** When it was last heard from; null when not recorded. */
  lastAt: string | null;
}

export interface ConnectionsVerdict {
  /** `no` when a person is needed, `unread` when a read failed: a failed read is never a `yes`. */
  answer: 'yes' | 'no' | 'unread';
  checkedAt: string | null;
  needPerson: number;
  unread: number;
  /** The connections set up, which the counts are out of. */
  total: number;
  tasks: ConnectionTask[];
  rows: ConnectionRow[];
}

type Health = IntegrationHealthResponse;

const latest = (times: readonly (string | null)[]): string | null =>
  times.reduce<string | null>(
    (last, t) => (t !== null && (last === null || Date.parse(t) > Date.parse(last)) ? t : last),
    null,
  );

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
  canAct: true,
  ...more,
});

/** What the messages of a connection's senders ask of a person. */
function deliveryTasks(health: Health, connection: Connection): ConnectionTask[] {
  const providers = PROVIDERS_OF[connection] ?? [];
  const counted = health.webhooks.providers.filter((p) => providers.includes(p.provider));
  const listed = health.webhooks.failed.items.filter((i) => providers.includes(i.provider));
  const unfinished = listed.filter((i) => SOURCE_UNFINISHED.has(i.errorCode));
  const failed = listed.filter((i) => !SOURCE_UNFINISHED.has(i.errorCode));
  // The list holds the newest only, so the day's own count can be the larger.
  const failedCount = Math.max(
    failed.length,
    counted.reduce((n, p) => n + p.failed24h, 0) - unfinished.length,
  );
  const now = Date.parse(health.generatedAt);
  const waitedTooLong = counted.filter(
    (p) =>
      p.oldestWaitingAt !== null &&
      now - Date.parse(p.oldestWaitingAt) >=
        PHASE2_ALERT_THRESHOLDS.webhookOldestWaitingMinutes * 60_000,
  );
  return [
    // No number: the messages are counted, not the leads in them.
    ...(unfinished.length > 0 ? [task(connection, 'source_unfinished')] : []),
    ...(failedCount > 0
      ? [
          task(connection, 'deliveries_failed', {
            count: failedCount,
            canAct: failed.some((i) => i.canProcessAgain),
          }),
        ]
      : []),
    ...(waitedTooLong.length > 0
      ? [
          task(connection, 'deliveries_stuck', {
            count: waitedTooLong.reduce((n, p) => n + p.waiting, 0),
          }),
        ]
      : []),
  ];
}

function whatsappTasks(health: Health): ConnectionTask[] {
  const { used, limit, failed } = health.whatsappBudget;
  return [
    ...health.whatsapp
      .filter((n) => n.quality === PHASE2_ALERT_THRESHOLDS.whatsappQualityLow)
      .map((n) => task('whatsapp', 'number_quality_low', { entityId: n.entityId })),
    ...(limit > 0 && used >= limit * PHASE2_ALERT_THRESHOLDS.whatsappBudgetShare
      ? [task('whatsapp', 'budget_nearly_full')]
      : []),
    ...(failed > 0 ? [task('whatsapp', 'messages_failed', { count: failed })] : []),
  ];
}

/** A computer serves several companies and has one row for each: what is its own is said once. */
function tallyTasks(health: Health): ConnectionTask[] {
  const seen = new Set<string>();
  return health.connectors.flatMap((c) => {
    const computer = { id: c.connectorId, name: c.name };
    const first = !seen.has(c.connectorId);
    seen.add(c.connectorId);
    if (c.health === 'silent') {
      if (!first) return [];
      const read = health.connectors.filter((other) => other.connectorId === c.connectorId);
      return [
        task('tally', 'computer_silent', {
          computer,
          companies: [...new Set(read.map((r) => r.entityId))],
          since: c.lastHeartbeatAt,
        }),
      ];
    }
    if (c.health === 'never_seen') {
      return first ? [task('tally', 'computer_never_heard', { computer })] : [];
    }
    return [
      ...(c.problem === null
        ? []
        : [task('tally', 'company_problem', { computer, entityId: c.entityId })]),
      ...(first && c.updateFailed !== null ? [task('tally', 'update_failed', { computer })] : []),
      ...(first && c.queueDepth >= PHASE5_ALERT_THRESHOLDS.connectorBacklogRows
        ? [task('tally', 'computer_backlog', { computer, count: c.queueDepth })]
        : []),
    ];
  });
}

function tasksOf(health: Health): ConnectionTask[] {
  const held = health.deadLetters.total;
  // The states the hourly jobs check tells the owner of (`runJobsCheck`).
  const jobs = health.jobs.filter((j) => !['ok', 'running', 'waiting'].includes(j.state)).length;
  // What has stopped comes before what was never set to work.
  const tally = tallyTasks(health);
  const silent = (t: ConnectionTask) => t.problem === 'computer_silent';
  return [
    ...tally.filter(silent),
    ...tally.filter((t) => !silent(t)),
    ...CONNECTIONS.flatMap((c) => deliveryTasks(health, c)),
    ...whatsappTasks(health),
    ...(held > 0 ? [task('updates', 'updates_held', { count: held })] : []),
    ...(jobs > 0 ? [task('upkeep', 'task_not_run', { count: jobs })] : []),
  ];
}

/** Whether a part of the store that did not answer is one this connection is judged or shown by. */
function isUnread(health: Health, connection: Connection): boolean {
  return health.unread.some((part) => {
    switch (part) {
      case 'messaging':
        return connection === 'whatsapp';
      case 'refused':
        return PROVIDERS_OF[connection] !== undefined;
      case 'publisher_run':
      case 'delivery_check':
        return connection === 'updates';
    }
  });
}

function rowOf(
  health: Health,
  connection: Connection,
  tasks: readonly ConnectionTask[],
): ConnectionRow {
  const providers = PROVIDERS_OF[connection];
  const counted = health.webhooks.providers.filter((p) => providers?.includes(p.provider));
  const sum = (of: (p: (typeof counted)[number]) => number) =>
    counted.reduce((n, p) => n + of(p), 0);
  const last24h =
    providers === undefined
      ? null
      : {
          received: sum((p) => p.received24h),
          failed: sum((p) => p.failed24h),
          refused: health.unread.includes('refused') ? null : sum((p) => p.refused24h),
        };
  const lastAt = {
    tally: latest(health.connectors.map((c) => c.lastHeartbeatAt)),
    updates: health.outbox.lastPublisherRun?.at ?? null,
    upkeep: latest(health.jobs.map((j) => j.lastRunAt)),
  };
  const state = (): ConnectionState => {
    if (tasks.some((t) => t.connection === connection)) return 'needs_person';
    if (connection === 'whatsapp' && health.whatsapp.length === 0) return 'not_set_up';
    if (connection === 'tally' && health.connectors.length === 0) return 'not_set_up';
    if (isUnread(health, connection)) return 'unread';
    return last24h?.received === 0 ? 'quiet' : 'working';
  };
  return {
    connection,
    state: state(),
    last24h,
    // The health check keeps no time for a message from another system.
    lastAt: connection in lastAt ? lastAt[connection as keyof typeof lastAt] : null,
  };
}

/**
 * The answer over Integration health's read, or over none (`null`: the whole read failed, and
 * nothing is known of any connection).
 */
export function connectionsVerdict(health: Health | null): ConnectionsVerdict {
  const tasks = health === null ? [] : tasksOf(health);
  const rows = CONNECTIONS.map((connection): ConnectionRow =>
    health === null
      ? { connection, state: 'unread', last24h: null, lastAt: null }
      : rowOf(health, connection, tasks),
  );
  const count = (state: ConnectionState) => rows.filter((r) => r.state === state).length;
  const needPerson = count('needs_person');
  const unread = count('unread');
  return {
    answer: needPerson > 0 ? 'no' : unread > 0 ? 'unread' : 'yes',
    checkedAt: health?.generatedAt ?? null,
    needPerson,
    unread,
    total: rows.length - count('not_set_up'),
    tasks,
    rows,
  };
}
