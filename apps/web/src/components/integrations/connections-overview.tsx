import type { IntegrationHealthResponse } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { LeadsIcon, MessagesIcon, TallyIcon, WentWrongIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { getFormatter, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  type Connection,
  type ConnectionProblem,
  type ConnectionRow,
  type ConnectionState,
  type ConnectionTask,
  type ConnectionsVerdict,
} from '../../observability/connections';
import { LIMITS } from '../../screens/connection-limits';
import { formatCount, formatRupees } from '../../screens/format';
import { DateTime, momentValues } from '../date-time';
import { ProcessAgain, SendHeldAgain } from './connection-acts';

const STATE_TONE = {
  works: 'success',
  quiet: 'neutral',
  needs_person: 'warning',
  // Not a failure anybody has seen, and never a Yes.
  cannot_tell: 'info',
  not_set_up: 'neutral',
} as const satisfies Record<ConnectionState, StatusTone>;

/** Where the row of a problem leads, when its button opens a page rather than acts. */
const LEADS_TO = {
  settings_missing: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  turned_away: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  turned_away_lately: {
    href: '/admin/integrations/details#integrations-webhooks',
    label: 'details',
  },
  number_unknown: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  number_shared: { href: '/settings/companies', label: 'companies' },
  call_unreadable: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  form_not_connected: { href: '/settings/lead-sources', label: 'connect' },
  form_not_matched: { href: '/settings/lead-sources', label: 'match' },
  page_access: { href: '/settings/lead-sources', label: 'page' },
  waited_too_long: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  number_quality_low: {
    href: '/admin/integrations/details#integrations-whatsapp',
    label: 'details',
  },
  budget_nearly_full: {
    href: '/admin/integrations/details#integrations-whatsapp',
    label: 'details',
  },
  messages_failed: { href: '/messages', label: 'messages' },
  messages_waiting: { href: '/messages', label: 'messages' },
  computer_silent: { href: '/admin/integrations/tally', label: 'computer' },
  computer_never_heard: { href: '/admin/integrations/tally', label: 'computer' },
  computer_not_linked: { href: '/admin/integrations/tally', label: 'link' },
  tally_closed_long: { href: '/admin/integrations/tally', label: 'computer' },
  records_set_aside: { href: '/admin/integrations/tally', label: 'computer' },
  company_problem: { href: '/admin/integrations/tally', label: 'computer' },
  update_failed: { href: '/admin/integrations/tally', label: 'computer' },
  computer_backlog: { href: '/admin/integrations/tally', label: 'computer' },
  // Where the list of the first page names none of them; else its button sends them again.
  messages_held: { href: '/admin/integrations/details#integrations-held', label: 'details' },
  updates_held: { href: '/admin/integrations/details#integrations-held', label: 'details' },
  updates_stuck: { href: '/admin/integrations/details#integrations-waiting', label: 'details' },
  task_not_run: { href: '/admin/integrations/details#integrations-jobs', label: 'details' },
} as const satisfies Partial<Record<ConnectionProblem, { href: string; label: string }>>;

/** What the time beside a line is of; "Since" where nothing says more. */
const SINCE = {
  settings_missing: 'lastIn',
  turned_away_lately: 'lastOne',
  number_unknown: 'first',
  number_shared: 'first',
  call_unreadable: 'first',
  form_not_connected: 'first',
  form_not_matched: 'first',
  page_access: 'first',
  not_handled: 'first',
  waited_too_long: 'first',
  computer_silent: 'silent',
  tally_closed_long: 'closed',
  task_not_run: 'ran',
} as const satisfies Partial<Record<ConnectionProblem, string>>;
const sinceOf = (problem: ConnectionProblem) =>
  problem in SINCE ? SINCE[problem as keyof typeof SINCE] : 'since';

const ICONS: Partial<Record<Connection, ReactNode>> = {
  tally: <TallyIcon aria-hidden />,
  whatsapp: <MessagesIcon aria-hidden />,
  facebook_forms: <LeadsIcon aria-hidden />,
  google_forms: <LeadsIcon aria-hidden />,
};

/**
 * What needs a person, one button a row, over every connection with how it stands. What each row
 * says is worked out by `connectionsVerdict()`; nothing here decides whether something is wrong.
 */
export async function ConnectionsOverview({
  verdict,
  health,
  companies,
}: {
  verdict: ConnectionsVerdict;
  /** The read the verdict came from; null when it failed. */
  health: IntegrationHealthResponse | null;
  companies: Record<number, string>;
}) {
  const t = await getTranslations('systems.connections');
  const format = await getFormatter();
  const namesOf = (ids: readonly number[]) =>
    format.list(
      ids.map((id) => companies[id] ?? t('otherCompany')),
      { type: 'conjunction' },
    );
  const reasonOf = (r: ConnectionRow) =>
    isProblem(r.reason)
      ? t('reason.needs_person')
      : t(`reason.${r.reason}`, {
          connection: r.connection,
          viewed: Object.keys(companies).length,
          companies: namesOf(r.companies),
        });
  return (
    <>
      {verdict.tasks.length === 0 ? null : (
        <Section title={t('todo')} note={formatCount(verdict.tasks.length)}>
          <TodoList label={t('todo')}>
            {verdict.tasks.map((task, place) => (
              <TodoItem
                key={[task.connection, task.problem, task.entityId, task.computer?.id].join(' ')}
                icon={ICONS[task.connection] ?? <WentWrongIcon aria-hidden />}
                title={t(`problem.${task.problem}`, {
                  ...wordsOf(task, companies),
                  connection: t(`names.${task.connection}`),
                  system: task.connection,
                })}
                {...(task.since === null
                  ? {}
                  : {
                      lateText: (
                        <span data-dynamic>
                          {t.rich(`since.${sinceOf(task.problem)}`, momentValues(task.since))}
                        </span>
                      ),
                    })}
                detail={
                  <>
                    {t(`detail.${task.problem}`, {
                      connection: t(`names.${task.connection}`),
                      system: task.connection,
                      days: LIMITS.lostForDays,
                      count: task.companies.length,
                      companies: namesOf(task.companies),
                    })}
                    {onlyRead(task) ? <span className="block">{t('chooseAll')}</span> : null}
                  </>
                }
                action={<Act task={task} first={place === 0} />}
              />
            ))}
          </TodoList>
        </Section>
      )}
      <Section title={t('all')}>
        <PlainTable
          caption={t('all')}
          rows={verdict.rows}
          rowKey={(r) => r.connection}
          columns={[
            {
              id: 'connection',
              header: t('columns.connection'),
              primary: true,
              cell: (r) => <span className="font-semibold">{t(`names.${r.connection}`)}</span>,
            },
            {
              id: 'state',
              header: t('columns.state'),
              phonePlace: 'own',
              phoneLabel: null,
              // data-dynamic: how a system stands, and since when, changes from day to day.
              cell: (r) => (
                <span data-dynamic>
                  <StatusBadge tone={STATE_TONE[r.state]}>{t(`state.${r.state}`)}</StatusBadge>
                  <span className="text-text-muted mt-1 block">{reasonOf(r)}</span>
                </span>
              ),
            },
            {
              id: 'last',
              header: t('columns.last'),
              cell: (r) => (
                <span data-dynamic>
                  {r.at === null ? (
                    <span className="text-text-muted">{t('notRecorded')}</span>
                  ) : isProblem(r.reason) ? (
                    t.rich(`since.${sinceOf(r.reason)}`, momentValues(r.at))
                  ) : r.state === 'quiet' ? (
                    t.rich('since.since', momentValues(r.at))
                  ) : (
                    <DateTime value={r.at} />
                  )}
                </span>
              ),
            },
            {
              id: 'day',
              header: t('columns.day'),
              // data-dynamic: the counts change from minute to minute.
              cell: (r) => (
                <span data-dynamic>
                  <LastDay row={r} voice={health?.aiSpend.voice} />
                </span>
              ),
            },
          ]}
        />
        <p className="text-text-muted">{t('leftOut')}</p>
      </Section>
    </>
  );
}

/** Whether a row's reason is a problem, whose words stand on its line of What to do. */
const isProblem = (reason: ConnectionRow['reason']): reason is ConnectionProblem =>
  reason === 'not_handled' || reason in LEADS_TO;

const wordsOf = (task: ConnectionTask, companies: Record<number, string>) => ({
  count: task.count ?? 0,
  computer: task.computer?.name ?? '',
  company: task.entityId === null ? '' : (companies[task.entityId] ?? ''),
});

/** Messages that came in for the whole group are not handled again from one company. */
const onlyRead = (task: ConnectionTask) => task.problem === 'not_handled' && !task.canAct;

const isHeldBack = (problem: ConnectionProblem) =>
  problem === 'updates_held' || problem === 'messages_held';

/** The one button of a row: it does it, or opens the page where it is done. */
async function Act({
  task,
  first,
}: {
  task: ConnectionTask;
  /** The first thing to do is the page's main button. */
  first: boolean;
}) {
  const t = await getTranslations('systems.connections');
  if (task.problem === 'not_handled') {
    if (onlyRead(task)) return null;
    return (
      <ProcessAgain
        first={first}
        label={t('processAgainLabel', { connection: t(`names.${task.connection}`) })}
        ids={task.again}
      />
    );
  }
  if (task.again.length > 0 && isHeldBack(task.problem)) {
    return (
      <SendHeldAgain
        first={first}
        label={t('sendAgainLabel', { connection: t(`names.${task.connection}`) })}
        ids={task.again}
      />
    );
  }
  // A company's own number for calls is a setting; WhatsApp's is the developer's to connect.
  const { href, label } =
    task.problem === 'number_unknown' && task.connection === 'calls'
      ? LEADS_TO.number_shared
      : LEADS_TO[task.problem];
  return (
    <Button asChild variant={first ? 'primary' : 'secondary'}>
      <Link href={href}>{t(`open.${label}`)}</Link>
    </Button>
  );
}

/** The last 24 hours in words, with what Talk to Shakti has spent today; what is nothing is left out. */
async function LastDay({
  row,
  voice,
}: {
  row: ConnectionRow;
  voice: IntegrationHealthResponse['aiSpend']['voice'] | undefined;
}) {
  const t = await getTranslations('systems.connections.day');
  const muted = (words: string) => <span className="text-text-muted">{words}</span>;
  if (row.last24h === null) return muted(t(row.reason === 'not_read' ? 'unread' : 'notCounted'));
  const { received, failed, refused } = row.last24h;
  const counted = [
    ...(received > 0 ? [t('received', { count: received })] : []),
    ...(failed > 0 ? [t('failed', { count: failed })] : []),
    ...((refused ?? 0) > 0 ? [t('refused', { count: refused ?? 0 })] : []),
    ...(row.connection === 'voice' && voice !== undefined && voice.talksToday > 0
      ? [t('spent', { amount: formatRupees(voice.today) })]
      : []),
  ];
  return counted.length === 0 ? muted(t('nothing')) : counted.join(', ');
}
