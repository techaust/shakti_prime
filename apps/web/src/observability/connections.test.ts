import {
  DATABASE_JOBS,
  INTEGRATION_HEALTH_STORE_PARTS,
  SCHEDULED_JOB_STATES,
  TallyCompanyProblemSchema,
  WEBHOOK_FAILURE_CAUSES,
  WEBHOOK_PROVIDERS,
  type IntegrationHealthResponse,
  type ScheduledJobState,
  type WebhookFailureCause,
  type WebhookProvider,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  CONNECTIONS,
  connectionsVerdict,
  PROOFS,
  type Connection,
  type ConnectionState,
  type ConnectionTask,
} from './connections';
import { TO_CUSTOMERS } from '../screens/connection-limits';
import { COMPUTER, HEALTHY, minutesAgo, NOW } from './connections.fixture';

type Health = IntegrationHealthResponse;
type Provider = Health['webhooks']['providers'][number];

const HOUR = 60;
const DAY = 24 * HOUR;

const computer = (change: Partial<Health['connectors'][number]>): Partial<Health> => ({
  connectors: HEALTHY.connectors.map((c) => ({ ...c, ...change })),
});
const providers = (
  names: readonly WebhookProvider[],
  change: Partial<Provider>,
): Partial<Health> => ({
  webhooks: {
    ...HEALTHY.webhooks,
    providers: HEALTHY.webhooks.providers.map((p) =>
      names.includes(p.provider) ? { ...p, ...change } : p,
    ),
  },
});
const failed = (cause: WebhookFailureCause, again: string[] = ['id']): Partial<Provider> => ({
  failures: [{ cause, count: 2, oldestAt: minutesAgo(3 * DAY), again }],
});
const turnedAway = [minutesAgo(1), minutesAgo(5), minutesAgo(9)];
/** Nothing in the last day; the last message came, and was handled, `minutes` ago. */
const lastCame = (minutes: number): Partial<Provider> => ({
  received24h: 0,
  processed24h: 0,
  lastReceivedAt: minutesAgo(minutes),
  lastProcessedAt: minutesAgo(minutes),
  refusedAt: [],
});
const neverCame: Partial<Provider> = {
  received24h: 0,
  processed24h: 0,
  lastReceivedAt: null,
  lastProcessedAt: null,
  refusedAt: [],
};
const job = (state: ScheduledJobState): Partial<Health> => ({
  jobs: HEALTHY.jobs.map((j, i) => (i === 0 ? { ...j, state } : j)),
});
const everyJob = (state: ScheduledJobState): Partial<Health> => ({
  jobs: DATABASE_JOBS.map((name) => ({
    job: name,
    state,
    lastRunAt: null,
    lastFinishedAt: null,
    everyHours: 24,
  })),
});
const budget = (change: Partial<Health['whatsappBudget']>): Partial<Health> => ({
  whatsappBudget: { ...HEALTHY.whatsappBudget, ...change },
});
const round = (change: Partial<NonNullable<Health['outbox']['lastPublisherRun']>>) => ({
  outbox: {
    byType: [],
    lastPublisherRun: {
      at: minutesAgo(1),
      claimed: 4,
      published: 4,
      skipped: 0,
      failed: 0,
      deadLettered: 0,
      ...change,
    },
  },
});
/** The updates by which messages to customers go out. */
const outgoing = (change: Partial<Health['outbox']['byType'][number]>): Partial<Health> => ({
  outbox: {
    ...HEALTHY.outbox,
    byType: [
      {
        type: TO_CUSTOMERS,
        pending: 0,
        due: 0,
        deadLettered: 0,
        oldestPendingAt: null,
        ...change,
      },
    ],
  },
});
const held = (type: string, eventId = 'e-1'): Health['deadLetters']['items'][number] => ({
  eventId,
  type,
  entityId: 1,
  aggregateType: 'whatsapp_thread',
  aggregateId: 't',
  attempts: 10,
  errorCode: 'integration_unavailable',
  createdAt: minutesAgo(400),
  deadLetteredAt: minutesAgo(90),
});
const verdict = (change: Partial<Health> = {}) => connectionsVerdict({ ...HEALTHY, ...change });
const rowOf = (v: ReturnType<typeof verdict>, connection: Connection) => {
  const row = v.rows.find((r) => r.connection === connection);
  if (row === undefined) throw new Error(`no row for ${connection}`);
  return row;
};

const SENDERS = {
  whatsapp: ['meta_whatsapp'],
  facebook_forms: ['meta_leadgen'],
  google_forms: ['google_leadform'],
  calls: ['exotel_status', 'exotel_incoming'],
  voice: ['livekit'],
} as const satisfies Partial<Record<Connection, readonly WebhookProvider[]>>;
type Sender = keyof typeof SENDERS;

/** One line of the table's test: the state of the world, and what may be said of it. */
interface Line {
  name: string;
  change: Partial<Health>;
  at?: string | null;
  task?: Partial<ConnectionTask>;
}
type Lines = Partial<Record<string, readonly Line[]>>;

/** What holds for every system that is sent messages; a system adds its own lines to these. */
function messageLines(connection: Sender): Lines {
  const names = SENDERS[connection];
  const all = (change: Partial<Provider>) => providers(names, change);
  const one = (change: Partial<Provider>) => providers([names[0]], change);
  const since = minutesAgo(3 * DAY);
  return {
    // A: "Not set up", and so a Yes, for a system that had worked and lost its setting.
    settings_missing: [
      {
        name: 'it was heard today, and the server no longer holds its settings',
        change: one({ configured: false }),
        task: { problem: 'settings_missing', since: minutesAgo(20) },
      },
      {
        name: 'its settings have been gone since the last message a month ago',
        change: all({ ...lastCame(30 * DAY), configured: false }),
        task: { problem: 'settings_missing', since: minutesAgo(30 * DAY) },
      },
    ],
    // C: one message let in wiped out every refusal before it.
    turned_away_lately: [
      {
        name: 'thirty turned away since Saturday, and one let in since',
        change: one({
          refused24h: 34,
          turnedAwayLately: 30,
          refusedAt: [minutesAgo(21), minutesAgo(22), minutesAgo(23)],
        }),
        task: { problem: 'turned_away_lately', count: 30, since: minutesAgo(21) },
      },
    ],
    turned_away: [
      {
        name: 'three turned away and none let in since',
        change: one({ ...lastCame(2 * DAY), refusedAt: turnedAway, refused24h: 40 }),
        task: { problem: 'turned_away', since: minutesAgo(9) },
      },
      {
        name: 'every one ever sent turned away',
        change: one({ ...neverCame, refusedAt: turnedAway }),
        task: { problem: 'turned_away' },
      },
    ],
    not_handled: [
      {
        name: 'failed long ago, and nothing else wrong',
        change: one({ failures: [{ cause: 'other', count: 70, oldestAt: since, again: ['a'] }] }),
        task: { problem: 'not_handled', count: 70, since, again: ['a'], canAct: true },
      },
      {
        name: 'failed for another company',
        change: one(failed('other', [])),
        task: { problem: 'not_handled', count: 2, canAct: false },
      },
    ],
    waited_too_long: [
      {
        name: 'waiting half an hour',
        change: one({ waiting: 4, oldestWaitingAt: minutesAgo(30) }),
        task: { problem: 'waited_too_long', count: 4, since: minutesAgo(30) },
      },
    ],
    store_unread: [
      { name: 'who was turned away could not be read', change: { unread: ['refused'] }, at: null },
    ],
    message_handled: [
      { name: 'one went through today', change: {}, at: minutesAgo(19) },
      {
        name: 'one went through, and two strangers knocked since',
        change: one({ refusedAt: turnedAway.slice(0, 2) }),
        at: minutesAgo(19),
      },
      // E: strangers' posts to a public address, with no secret at all.
      {
        name: 'ninety strangers posted without a secret',
        change: one({ refused24h: 90, turnedAwayLately: 0, refusedAt: [] }),
        at: minutesAgo(19),
      },
      {
        name: 'one was let in after three were turned away',
        change: one({ refusedAt: [minutesAgo(21), minutesAgo(22), minutesAgo(23)] }),
        at: minutesAgo(19),
      },
    ],
    // 1: "Quiet" for a system that has never been heard from.
    never_heard: [{ name: 'set up, and never heard from', change: all(neverCame), at: null }],
    not_handled_yet: [
      {
        name: 'came in, and not one was handled',
        change: all({
          received24h: 3,
          processed24h: 0,
          waiting: 3,
          oldestWaitingAt: minutesAgo(4),
          lastReceivedAt: minutesAgo(2),
          lastProcessedAt: null,
        }),
        at: minutesAgo(2),
      },
    ],
    silent_too_long: [
      { name: 'silent for a month', change: all(lastCame(30 * DAY)), at: minutesAgo(30 * DAY) },
    ],
    quiet_lately: [
      {
        name: 'silent since two days ago',
        change: all(lastCame(2 * DAY)),
        at: minutesAgo(2 * DAY),
      },
    ],
    no_settings: [
      {
        name: 'the server holds no settings for it',
        change: all({ ...neverCame, configured: false }),
        at: null,
      },
    ],
  };
}

function formLines(connection: 'facebook_forms' | 'google_forms'): Lines {
  const [name] = SENDERS[connection];
  const source = (cause: WebhookFailureCause, problem: ConnectionTask['problem']): Line => ({
    name: `set aside for ${cause}`,
    change: providers([name], failed(cause)),
    task: { problem, count: 2, since: minutesAgo(3 * DAY) },
  });
  return {
    ...messageLines(connection),
    form_not_connected: [source('form_not_connected', 'form_not_connected')],
    form_not_matched: [source('form_not_matched', 'form_not_matched')],
    page_access: [source('page_access', 'page_access')],
    no_form: [
      {
        name: 'no form is connected',
        change: providers([name], { ...neverCame, forms: 0 }),
        at: null,
      },
    ],
  };
}

/**
 * Every line of the table, walked: per system, per rule, the states it must answer to. A rule with no
 * line here fails, and so does a line whose rule is gone.
 */
const LINES: Record<Connection, Lines> = {
  whatsapp: {
    ...messageLines('whatsapp'),
    // B: another company's message went through, and twelve customers wrote to nobody.
    number_unknown: [
      {
        name: 'messages to a number no company has',
        change: providers(['meta_whatsapp'], {
          failures: [{ cause: 'number_unknown', count: 12, oldestAt: minutesAgo(50), again: [] }],
        }),
        task: { problem: 'number_unknown', count: 12, since: minutesAgo(50) },
      },
    ],
    number_quality_low: [
      {
        name: 'Meta rates a number Low',
        change: { whatsapp: HEALTHY.whatsapp.map((n) => ({ ...n, quality: 'red' as const })) },
        task: { problem: 'number_quality_low', entityId: 1 },
      },
    ],
    budget_nearly_full: [
      {
        name: 'the day’s chats used up',
        change: budget({ used: 1_000 }),
        task: { problem: 'budget_nearly_full' },
      },
    ],
    // N: an answer written in a chat that waits for the updates to be sent.
    messages_waiting: [
      {
        name: 'messages to customers wait an hour',
        change: outgoing({ pending: 3, due: 3, oldestPendingAt: minutesAgo(60) }),
        task: { problem: 'messages_waiting', count: null, since: minutesAgo(60) },
      },
    ],
    messages_held: [
      {
        name: 'messages to customers were held back',
        change: {
          ...outgoing({ deadLettered: 1 }),
          deadLetters: { total: 1, items: [held(TO_CUSTOMERS)], nextCursor: null },
        },
        task: { problem: 'messages_held', count: 1, since: minutesAgo(90), again: ['e-1'] },
      },
    ],
    messages_failed: [
      {
        name: 'messages that reached nobody',
        change: budget({ failed: 3 }),
        task: { problem: 'messages_failed', count: 3 },
      },
    ],
    no_number: [
      {
        name: 'no number, and nothing ever came',
        change: { whatsapp: [], ...providers(['meta_whatsapp'], neverCame) },
        at: null,
      },
    ],
    store_unread: [
      ...(messageLines('whatsapp').store_unread ?? []),
      { name: 'Meta’s rating could not be read', change: { unread: ['messaging'] }, at: null },
    ],
  },
  facebook_forms: formLines('facebook_forms'),
  google_forms: formLines('google_forms'),
  calls: {
    ...messageLines('calls'),
    // L: nine calls to a new line, behind one that came in.
    ...Object.fromEntries(
      (['number_unknown', 'number_shared', 'call_unreadable'] as const).map((cause) => [
        cause,
        [
          {
            name: `calls lost for ${cause}`,
            change: providers(['exotel_incoming'], {
              failures: [{ cause, count: 9, oldestAt: minutesAgo(2 * DAY), again: [] }],
            }),
            task: { problem: cause, count: 9, since: minutesAgo(2 * DAY) },
          },
        ],
      ]),
    ),
  },
  voice: {
    ...messageLines('voice'),
    stopped_by_person: [
      {
        name: 'a person stopped it',
        change: { voiceStoppedAt: minutesAgo(90), ...providers(['livekit'], neverCame) },
        at: minutesAgo(90),
      },
    ],
    talks_unheard: [
      {
        name: 'people talked today and nothing was heard of it',
        change: {
          ...providers(['livekit'], lastCame(2 * DAY)),
          aiSpend: {
            ...HEALTHY.aiSpend,
            voice: { today: '4.00', monthToDate: '4.00', talksToday: 2, talksMonthToDate: 2 },
          },
        },
        at: minutesAgo(2 * DAY),
      },
    ],
  },
  tally: {
    computer_silent: [
      {
        name: 'a computer that stopped answering',
        change: computer({ health: 'silent', silent: true, lastHeartbeatAt: minutesAgo(90) }),
        task: {
          problem: 'computer_silent',
          computer: { id: COMPUTER, name: 'Accounts computer' },
          companies: [1],
          since: minutesAgo(90),
        },
      },
    ],
    computer_never_heard: [
      {
        name: 'a linked computer that never answered',
        change: computer({ health: 'never_seen', lastHeartbeatAt: null, reachable: null }),
        task: { problem: 'computer_never_heard' },
      },
      // 9: a computer added and never answered, invisible because no company is linked to it.
      {
        name: 'a computer that never answered and reads no company',
        change: {
          unlinkedConnectors: [
            {
              connectorId: 'new',
              name: 'Shop computer',
              lastHeartbeatAt: null,
              health: 'never_seen',
            },
          ],
        },
        task: {
          problem: 'computer_never_heard',
          computer: { id: 'new', name: 'Shop computer' },
        },
      },
    ],
    computer_not_linked: [
      {
        name: 'a computer that answers and reads no company',
        change: {
          connectors: [],
          unlinkedConnectors: [
            { connectorId: 'new', name: 'Shop', lastHeartbeatAt: minutesAgo(2), health: 'ok' },
          ],
        },
        task: { problem: 'computer_not_linked' },
      },
    ],
    company_problem: [
      {
        name: 'a company it does not read as it should',
        change: computer({ problem: 'tally_behind_bos' }),
        task: { problem: 'company_problem', entityId: 1 },
      },
    ],
    tally_closed_long: [
      {
        name: 'Tally closed there for a day',
        change: computer({ reachable: false, unreachableSince: minutesAgo(DAY) }),
        task: { problem: 'tally_closed_long', since: minutesAgo(DAY), companies: [1] },
      },
    ],
    records_set_aside: [
      {
        name: 'records it set aside',
        change: computer({ heldRows: 7 }),
        task: { problem: 'records_set_aside', count: 7 },
      },
    ],
    computer_backlog: [
      {
        name: 'as much waiting as the alert allows',
        change: computer({ queueDepth: 100 }),
        task: { problem: 'computer_backlog', count: 100 },
      },
    ],
    update_failed: [
      {
        name: 'a new version it could not take',
        change: computer({
          updateFailed: { version: '1.3.0', problem: 'download_failed', reportedAt: NOW },
        }),
        task: { problem: 'update_failed', since: NOW },
      },
    ],
    no_computer: [{ name: 'no computer', change: { connectors: [] }, at: null }],
    computer_late: [
      {
        name: 'one or two signs late',
        change: computer({ health: 'late', lastHeartbeatAt: minutesAgo(12) }),
        at: minutesAgo(12),
      },
    ],
    tally_not_known: [
      {
        name: 'it answers, and has not said whether Tally is open',
        change: computer({ reachable: null }),
        at: minutesAgo(3),
      },
      {
        name: 'Tally is open there, and it has not said how far it is',
        change: computer({ lag: null }),
        at: minutesAgo(3),
      },
    ],
    // D: signs every five minutes, 90,000 changes to come, and no record for a day.
    no_records: [
      {
        name: 'changes to come and no record for a day',
        change: computer({ lag: 90_000, lastBatchAt: minutesAgo(DAY) }),
        at: minutesAgo(DAY),
      },
      {
        name: 'changes to come and never a record',
        change: computer({ lag: 90_000, lastBatchAt: null }),
        at: null,
      },
    ],
    // 2: a computer that answers while Tally is closed on it is not "Working".
    tally_closed: [
      {
        name: 'Tally closed there since last night',
        change: computer({ reachable: false, unreachableSince: minutesAgo(10 * HOUR) }),
        at: minutesAgo(10 * HOUR),
      },
    ],
    computer_answers: [
      { name: 'every computer answers', change: {}, at: minutesAgo(3) },
      {
        name: 'changes are on their way, the last an hour ago',
        change: computer({ lag: 90_000 }),
        at: minutesAgo(3),
      },
      {
        name: 'nothing is to come, and the last record is a week old',
        change: computer({ lastBatchAt: minutesAgo(7 * DAY) }),
        at: minutesAgo(3),
      },
    ],
  },
  updates: {
    updates_held: [
      {
        name: 'some held back',
        change: { deadLetters: { total: 2, items: [], nextCursor: null } },
        task: { problem: 'updates_held', count: 2 },
      },
    ],
    updates_stuck: [
      {
        name: 'some waiting an hour while the rounds go on',
        change: {
          outbox: {
            ...round({}).outbox,
            byType: [
              {
                type: 'crm.lead.created',
                // K: one is late, and the others of its kind came this minute.
                pending: 26,
                due: 26,
                deadLettered: 0,
                oldestPendingAt: minutesAgo(60),
              },
            ],
          },
        },
        task: { problem: 'updates_stuck', count: null, since: minutesAgo(60) },
      },
    ],
    store_unread: [
      { name: 'the last round could not be read', change: { unread: ['publisher_run'] } },
      { name: 'the last check could not be read', change: { unread: ['delivery_check'] } },
    ],
    no_round: [
      {
        name: 'no round ever',
        change: { outbox: { byType: [], lastPublisherRun: null } },
        at: null,
      },
      {
        name: 'no round for a quarter of an hour',
        change: round({ at: minutesAgo(16) }),
        at: minutesAgo(16),
      },
    ],
    round_sent_nothing: [
      {
        name: 'the last round sent none of what it took',
        change: round({ published: 0, failed: 4 }),
        at: minutesAgo(1),
      },
    ],
    round_done: [
      { name: 'a round a minute ago', change: {}, at: minutesAgo(1) },
      { name: 'one of its updates did not go', change: round({ failed: 1 }), at: minutesAgo(1) },
    ],
  },
  upkeep: {
    task_not_run: (['missing', 'paused', 'failed', 'stuck', 'late'] as const).map((state) => ({
      name: `a task that is ${state}`,
      change: job(state),
      task: { problem: 'task_not_run', count: 1 },
    })),
    no_result: [
      { name: 'no task is listed at all', change: { jobs: [] }, at: null },
      { name: 'the first ever is still running', change: everyJob('running'), at: null },
    ],
    not_due_yet: [{ name: 'none is due yet', change: everyJob('waiting'), at: null }],
    tasks_done: [
      { name: 'all have run', change: {}, at: minutesAgo(600) },
      { name: 'one is running now', change: job('running'), at: minutesAgo(601) },
      { name: 'one is not due yet', change: job('waiting'), at: minutesAgo(601) },
    ],
  },
};

describe('the table of what proves each answer', () => {
  it.each(CONNECTIONS)('has a line here for every rule of %s, and no other', (connection) => {
    expect(Object.keys(LINES[connection]).sort()).toEqual(
      PROOFS[connection].map((rule) => rule.id).sort(),
    );
  });

  const walked = CONNECTIONS.flatMap((connection) =>
    PROOFS[connection].flatMap((rule) =>
      (LINES[connection][rule.id] ?? []).map(
        (line) => [connection, rule.answer, line.name, rule.id, line] as const,
      ),
    ),
  );
  it.each(walked)('%s: %s when %s', (connection, answer, _name, reason, line) => {
    const v = verdict(line.change);
    const row = rowOf(v, connection);
    if (answer === 'was_lost') {
      // It works again: the answer stays Yes, and what was lost is on the list all the same.
      expect(row).toMatchObject({ state: 'works', reason: 'message_handled' });
      expect(v.tasks).toEqual([expect.objectContaining({ connection, ...line.task })]);
      expect(v).toMatchObject({ answer: 'yes', lost: true });
      return;
    }
    expect(v.lost).toBe(false);
    expect(row).toMatchObject({ state: answer, reason });
    if (line.at !== undefined) expect(row.at).toBe(line.at);
    const own = v.tasks.filter((t) => t.connection === connection);
    if (answer === 'needs_person') {
      expect(own).toEqual([expect.objectContaining({ connection, ...line.task })]);
    } else expect(own).toEqual([]);
    // Yes only where the system works or is rightly quiet, or is not set up and not counted.
    const others = v.rows.filter((r) => r.connection !== connection);
    const fine = (state: ConnectionState) => ['works', 'quiet', 'not_set_up'].includes(state);
    if (others.every((r) => fine(r.state))) {
      expect(v.answer === 'yes').toBe(fine(answer));
    }
    if (!fine(answer)) expect(v.answer).not.toBe('yes');
  });

  /** Where each cause can stand. A cause added to the health check and not here does not compile. */
  const CAUSES_AT = {
    form_not_connected: ['meta_leadgen', 'google_leadform'],
    form_not_matched: ['meta_leadgen', 'google_leadform'],
    page_access: ['meta_leadgen', 'google_leadform'],
    number_unknown: ['meta_whatsapp', 'exotel_incoming'],
    number_shared: ['exotel_incoming'],
    call_unreadable: ['exotel_incoming'],
    other: WEBHOOK_PROVIDERS,
  } as const satisfies Record<WebhookFailureCause, readonly WebhookProvider[]>;
  const placed = WEBHOOK_FAILURE_CAUSES.flatMap((cause) =>
    CAUSES_AT[cause].map((provider) => [cause, provider] as const),
  );
  it.each(placed)('asks for a person over %s at %s, whatever else is well', (cause, provider) => {
    const v = verdict(
      providers([provider], {
        failures: [{ cause, count: 1, oldestAt: minutesAgo(70 * HOUR), again: [] }],
      }),
    );
    expect(v).toMatchObject({ answer: 'no', tasks: [{ count: 1 }] });
  });

  it.each(TallyCompanyProblemSchema.options)('asks for a person over %s at Tally', (problem) => {
    expect(verdict(computer({ problem })).answer).toBe('no');
  });

  it('knows every state a nightly task can be in', () => {
    // A state added to the health check without a line above fails here.
    const lines = LINES.upkeep;
    const seen = Object.values(lines).flatMap((l) =>
      (l ?? []).flatMap(({ change }) => (change.jobs ?? HEALTHY.jobs).map((j) => j.state)),
    );
    expect(new Set(seen)).toEqual(new Set(SCHEDULED_JOB_STATES));
  });

  it('says nothing works that nothing shows to work', () => {
    // A server on its first day: everything has its settings, and nothing has happened.
    const v = verdict({
      ...providers(Object.values(SENDERS).flat(), neverCame),
      ...everyJob('waiting'),
      outbox: { byType: [], lastPublisherRun: null },
      connectors: [],
    });
    expect(v.rows.filter((r) => r.state === 'works')).toEqual([]);
    expect(v.answer).toBe('unknown');
  });
});

describe('connectionsVerdict', () => {
  it('says yes when every connection works, with the time it was checked', () => {
    const v = verdict();
    expect(v).toMatchObject({ answer: 'yes', checkedAt: NOW, total: 8, tasks: [] });
    expect(v.named).toEqual({
      works: [...CONNECTIONS],
      needs_person: [],
      quiet: [],
      cannot_tell: [],
      not_set_up: [],
    });
  });

  it('names what needs a person and what nobody can tell, whichever way the answer falls', () => {
    const v = verdict({
      ...providers(['google_leadform'], neverCame),
      ...computer({ health: 'silent' }),
    });
    expect(v).toMatchObject({ answer: 'no', total: 8 });
    expect(v.named).toMatchObject({ needs_person: ['tally'], cannot_tell: ['google_forms'] });
    const only = verdict(providers(['google_leadform'], neverCame));
    expect(only).toMatchObject({ answer: 'unknown', tasks: [] });
    expect(only.named.cannot_tell).toEqual(['google_forms']);
  });

  it('stays at yes for what is rightly quiet, and names it', () => {
    const v = verdict(providers(['livekit'], lastCame(3 * DAY)));
    expect(v).toMatchObject({ answer: 'yes', total: 8 });
    expect(v.named.quiet).toEqual(['voice']);
  });

  it('is never a yes when nothing is connected', () => {
    // 10: a server with no key is not set up, and is not counted as working.
    const v = verdict({
      ...providers(Object.values(SENDERS).flat(), { ...neverCame, configured: false }),
      connectors: [],
    });
    expect(v).toMatchObject({ answer: 'none', total: 2 });
    expect(v.named.not_set_up).toHaveLength(6);
  });

  it('counts connections, not problems, and says a computer’s silence once for its companies', () => {
    const [one] = HEALTHY.connectors;
    if (one === undefined) throw new Error('no computer');
    const v = verdict({
      connectors: [1, 2, 3].map((entityId) => ({ ...one, entityId, health: 'silent' as const })),
      ...budget({ failed: 1, used: 1_000 }),
    });
    expect(v.named.needs_person).toEqual(['whatsapp', 'tally']);
    expect(v.tasks.map((t) => t.problem)).toEqual([
      'computer_silent',
      'budget_nearly_full',
      'messages_failed',
    ]);
    expect(v.tasks[0]).toMatchObject({ companies: [1, 2, 3], since: one.lastHeartbeatAt });
  });

  it('sends again the messages to customers at WhatsApp, and the others at the updates', () => {
    const v = verdict({
      ...outgoing({ deadLettered: 1 }),
      deadLetters: {
        total: 2,
        items: [held(TO_CUSTOMERS, 'e-1'), held('crm.lead.created', 'e-2')],
        nextCursor: null,
      },
    });
    expect(v.tasks).toMatchObject([
      { connection: 'whatsapp', problem: 'messages_held', count: 1, again: ['e-1'] },
      { connection: 'updates', problem: 'updates_held', count: 1, again: ['e-2'] },
    ]);
    // A message that waits a moment is on its way.
    const moment = outgoing({ pending: 1, due: 1, oldestPendingAt: minutesAgo(2) });
    expect(verdict(moment).tasks).toEqual([]);
  });

  it('puts a computer that went silent before one that never answered', () => {
    const [one] = HEALTHY.connectors;
    if (one === undefined) throw new Error('no computer');
    const v = verdict({
      connectors: [
        { ...one, connectorId: 'new', health: 'never_seen', lastHeartbeatAt: null },
        { ...one, health: 'silent' },
      ],
    });
    expect(v.tasks.map((t) => t.problem)).toEqual(['computer_silent', 'computer_never_heard']);
  });

  it('is never a yes when a read failed, whichever part it was', () => {
    for (const part of INTEGRATION_HEALTH_STORE_PARTS) {
      expect(verdict({ unread: [part] })).toMatchObject({ answer: 'unknown', tasks: [] });
    }
    expect(rowOf(verdict({ unread: ['refused'] }), 'whatsapp').last24h).toEqual({
      received: 5,
      failed: 0,
      refused: null,
    });
  });

  it('is not checked at all when the whole read failed', () => {
    const v = connectionsVerdict(null);
    expect(v).toMatchObject({ answer: 'unknown', checkedAt: null, total: 8, tasks: [] });
    expect(v.named.cannot_tell).toEqual([...CONNECTIONS]);
    expect(v.rows.every((r) => r.reason === 'not_read')).toBe(true);
  });

  it('keeps a known problem in sight beside a read that failed', () => {
    const v = verdict({ unread: ['messaging'], ...budget({ failed: 1 }) });
    // Failed messages come from the database, so WhatsApp still needs a person without the store.
    expect(v).toMatchObject({ answer: 'no' });
    expect(v.named).toMatchObject({ needs_person: ['whatsapp'], cannot_tell: [] });
  });

  it('shows the last 24 hours where they are counted, two call systems as one', () => {
    const v = verdict();
    expect(rowOf(v, 'calls').last24h).toEqual({ received: 10, failed: 0, refused: 2 });
    expect(rowOf(v, 'tally').last24h).toBeNull();
  });
});
