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
  PROVIDERS_OF,
  SOURCE_UNFINISHED,
  type Connection,
  type ConnectionProblem,
  type ConnectionRow,
  type ConnectionState,
  type ConnectionTask,
  type ConnectionsVerdict,
} from '../../observability/connections';
import { formatCount } from '../../screens/format';
import { DateTime, momentValues } from '../date-time';
import { ProcessAgain, SendHeldAgain } from './connection-acts';

const STATE_TONE = {
  working: 'success',
  quiet: 'neutral',
  needs_person: 'warning',
  unread: 'danger',
  not_set_up: 'neutral',
} as const satisfies Record<ConnectionState, StatusTone>;

/** Where the row of a problem leads, when its button opens a page rather than acts. */
const LEADS_TO = {
  source_unfinished: { href: '/settings/lead-sources', label: 'connect' },
  deliveries_stuck: { href: '/admin/integrations/details#integrations-webhooks', label: 'details' },
  number_quality_low: {
    href: '/admin/integrations/details#integrations-whatsapp',
    label: 'details',
  },
  budget_nearly_full: {
    href: '/admin/integrations/details#integrations-whatsapp',
    label: 'details',
  },
  messages_failed: { href: '/messages', label: 'messages' },
  computer_silent: { href: '/admin/integrations/tally', label: 'computer' },
  computer_never_heard: { href: '/admin/integrations/tally', label: 'computer' },
  company_problem: { href: '/admin/integrations/tally', label: 'computer' },
  update_failed: { href: '/admin/integrations/tally', label: 'computer' },
  computer_backlog: { href: '/admin/integrations/tally', label: 'computer' },
  task_not_run: { href: '/admin/integrations/details#integrations-jobs', label: 'details' },
} as const satisfies Partial<Record<ConnectionProblem, { href: string; label: string }>>;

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
  return (
    <>
      {verdict.tasks.length === 0 ? null : (
        <Section title={t('todo')} note={formatCount(verdict.tasks.length)}>
          <TodoList label={t('todo')}>
            {verdict.tasks.map((task, place) => (
              <TodoItem
                key={[task.connection, task.problem, task.entityId, task.computer?.id].join(' ')}
                icon={ICONS[task.connection] ?? <WentWrongIcon aria-hidden />}
                title={t(`problem.${task.problem}`, wordsOf(task, companies))}
                {...(task.since === null
                  ? {}
                  : {
                      lateText: (
                        <span data-dynamic>{t.rich('silentSince', momentValues(task.since))}</span>
                      ),
                    })}
                detail={
                  <>
                    {t(`detail.${task.problem}`, {
                      connection: t(`names.${task.connection}`),
                      companies: format.list(
                        task.companies.map((id) => companies[id] ?? t('otherCompany')),
                        { type: 'conjunction' },
                      ),
                    })}
                    {onlyRead(task) ? <span className="block">{t('chooseAll')}</span> : null}
                  </>
                }
                action={<Act task={task} health={health} first={place === 0} />}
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
              id: 'day',
              header: t('columns.day'),
              // data-dynamic: the counts and times change from minute to minute.
              cell: (r) => (
                <span data-dynamic>
                  <LastDay row={r} />
                </span>
              ),
            },
            {
              id: 'last',
              header: t('columns.last'),
              cell: (r) =>
                r.lastAt === null ? (
                  <span className="text-text-muted">{t('notRecorded')}</span>
                ) : (
                  <DateTime value={r.lastAt} />
                ),
            },
            {
              id: 'state',
              header: t('columns.state'),
              cell: (r) => (
                <StatusBadge tone={STATE_TONE[r.state]}>{t(`state.${r.state}`)}</StatusBadge>
              ),
            },
          ]}
        />
      </Section>
    </>
  );
}

const wordsOf = (task: ConnectionTask, companies: Record<number, string>) => ({
  count: task.count ?? 0,
  computer: task.computer?.name ?? '',
  company: task.entityId === null ? '' : (companies[task.entityId] ?? ''),
});

/** Messages that came in for the whole group are not handled again from one company. */
const onlyRead = (task: ConnectionTask) => task.problem === 'deliveries_failed' && !task.canAct;

/** The one button of a row: it does it, or opens the page where it is done. */
async function Act({
  task,
  health,
  first,
}: {
  task: ConnectionTask;
  health: IntegrationHealthResponse | null;
  /** The first thing to do is the page's main button. */
  first: boolean;
}) {
  const t = await getTranslations('systems.connections');
  if (task.problem === 'deliveries_failed') {
    if (onlyRead(task)) return null;
    const from = PROVIDERS_OF[task.connection] ?? [];
    return (
      <ProcessAgain
        first={first}
        label={t('processAgainLabel', { connection: t(`names.${task.connection}`) })}
        ids={(health?.webhooks.failed.items ?? [])
          .filter(
            (i) =>
              from.includes(i.provider) && i.canProcessAgain && !SOURCE_UNFINISHED.has(i.errorCode),
          )
          .map((i) => i.inboxId)}
      />
    );
  }
  if (task.problem === 'updates_held') {
    return (
      <SendHeldAgain first={first} ids={(health?.deadLetters.items ?? []).map((e) => e.eventId)} />
    );
  }
  const { href, label } = LEADS_TO[task.problem];
  return (
    <Button asChild variant={first ? 'primary' : 'secondary'}>
      <Link href={href}>{t(`open.${label}`)}</Link>
    </Button>
  );
}

/** The last 24 hours in words; what is nothing is left out. */
async function LastDay({ row }: { row: ConnectionRow }) {
  const t = await getTranslations('systems.connections.day');
  const muted = (words: string) => <span className="text-text-muted">{words}</span>;
  if (row.last24h === null) return muted(t(row.state === 'unread' ? 'unread' : 'notCounted'));
  const { received, failed, refused } = row.last24h;
  if (received === 0 && failed === 0 && (refused ?? 0) === 0) return muted(t('nothing'));
  return [
    t('received', { count: received }),
    ...(failed > 0 ? [t('failed', { count: failed })] : []),
    ...((refused ?? 0) > 0 ? [t('refused', { count: refused ?? 0 })] : []),
  ].join(', ');
}
