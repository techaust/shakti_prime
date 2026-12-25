'use client';

import type {
  ActivityDto,
  CustomerHeaderDto,
  CustomerLeadDto,
  CustomerOpenDto,
  CustomerTaskDto,
  CustomerWorkDto,
} from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { LeadsIcon, OrdersIcon, ProjectsIcon, WaitsIcon } from '@shakti/ui/icons';
import { keepDates } from '@shakti/ui/keep-dates';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { cancelTask, completeTask } from '../../actions/crm';
import { TASK_KINDS } from '../../screens/contract-values';
import { customerHref, mapHref } from '../../screens/customers';
import { formatDateTime } from '../../screens/format';
import { leadPageHref } from '../../screens/lead-page';
import { oneOf } from '../../screens/words';
import { PartFailure } from '../calling/signal';
import { useCommand } from '../screens/use-command';
import { PageMore } from '../shell/page-more';
import type { SoldGoing } from '../sold/sold-projects';
import { CallPerson } from './call-person';
import { useCustomerAsk, workHref } from './customer-screen';
import { useLeadName } from './lead-name';
import { TimelineRow } from './timeline-row';
import { WorkBadge } from './work-badge';

const ICONS = { lead: LeadsIcon, order: OrdersIcon, project: ProjectsIcon } as const;

/**
 * Open now (docs/runs/phase7/vs-customers.md, point 13): what waits with this customer, what waits
 * longest first, each line opening its own page; the tasks; the last contact; and beside them who
 * to call and where.
 */
export function OpenView({
  header,
  view,
  history,
  now,
  sold = [],
  readsAllProjects = true,
}: {
  header: CustomerHeaderDto;
  view: CustomerOpenDto;
  /** The newest rows of the history. */
  history: readonly ActivityDto[];
  /** When the page was read, for what is late. */
  now: string;
  /** The projects going on of orders the person sold and that they may not open. */
  sold?: readonly SoldGoing[];
  /** Without it a customer may have a project the person is not told of, so nobody says there is none. */
  readsAllProjects?: boolean;
}) {
  const t = useTranslations('customerPage.open');
  const title = t(readsAllProjects ? 'title' : 'titleSome', {
    count: view.work.length + sold.length,
  });
  const { accountId, entityId } = header;
  const closed = view.leads.filter((lead) => lead.state === 'won' || lead.state === 'lost');
  const states = useTranslations('leads.state');
  const leadName = useLeadName(view.leads);
  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-8">
        <Section title={title}>
          {view.work.length + sold.length === 0 ? (
            <p className="text-text-muted">{t(readsAllProjects ? 'nothing' : 'nothingSome')}</p>
          ) : (
            <TodoList label={title}>
              {view.work.map((work) => {
                const lead = view.leads.find((one) => one.id === work.id);
                return (
                  <Work
                    key={work.id}
                    work={work}
                    entityId={entityId}
                    lead={lead}
                    leadName={lead === undefined ? undefined : leadName(lead)}
                  />
                );
              })}
              {sold.map((project) => (
                <TodoItem
                  key={`sold:${project.orderId}`}
                  icon={<ProjectsIcon />}
                  title={
                    <Link
                      href={customerHref(accountId, entityId, 'orders')}
                      className="underline-offset-4 hover:underline"
                    >
                      {project.title}
                    </Link>
                  }
                  detail={project.detail}
                />
              ))}
            </TodoList>
          )}
        </Section>
        {view.tasks.length === 0 ? null : (
          <Tasks tasks={view.tasks} canWork={header.canWorkLeads} now={now} />
        )}
        <Section
          title={t('last')}
          {...(history.length === 0
            ? {}
            : {
                link: (
                  <Link href={customerHref(accountId, entityId, 'history')}>{t('everything')}</Link>
                ),
              })}
        >
          {history.length === 0 ? (
            <p className="text-text-muted">{t('noHistory')}</p>
          ) : (
            <ol className="flex flex-col">
              {history.map((item) => (
                <TimelineRow key={item.id} item={item} />
              ))}
            </ol>
          )}
        </Section>
        {closed.length === 0 ? null : (
          <Fold title={t('closed')} count={closed.length}>
            <ul className="flex flex-col gap-2">
              {closed.map((lead) => (
                <li key={lead.id}>
                  <Link
                    href={leadPageHref(entityId, lead.id)}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {keepDates(leadName(lead))}
                  </Link>
                  <span className="text-text-muted">{`, ${states(lead.state)}`}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        <Who header={header} contact={view.contact} />
        <Where site={view.site} />
      </div>
    </div>
  );
}

/** One thing that is open, by its own name, with where it stands and what it waits for. */
function Work({
  work,
  entityId,
  lead,
  leadName,
}: {
  work: CustomerWorkDto;
  entityId: number;
  lead: CustomerLeadDto | undefined;
  /** The lead's own name among the customer's leads. */
  leadName: string | undefined;
}) {
  const t = useTranslations('customerPage');
  const words = useTranslations('customers.leads');
  const sizing = useTranslations('sizing');
  const Icon = ICONS[work.kind];
  const title =
    work.kind === 'lead'
      ? (leadName ?? work.pipelineName)
      : work.kind === 'order'
        ? t('bandOrder', { number: work.soNo })
        : t('bandProject', { number: work.projectNo });
  return (
    <TodoItem
      icon={<Icon />}
      title={
        <Link href={workHref(work, entityId)} className="underline-offset-4 hover:underline">
          {keepDates(title)}
        </Link>
      }
      {...(work.kind === 'lead'
        ? {
            detail: (
              <>
                {work.ownerName === null
                  ? t('open.withNobody', { stage: work.stageName })
                  : t('open.with', { stage: work.stageName, name: work.ownerName })}
                {(lead?.unreviewedSizings ?? []).map(({ kind, why }) => (
                  <span key={kind} className="text-warning block">
                    {words('unreviewedSizing', { kind: sizing(`kind.${kind}`) })}{' '}
                    {sizing(`result.nobodyToReview.${why}`)}
                  </span>
                ))}
              </>
            ),
          }
        : {})}
      action={
        <span className="flex items-center">
          <WorkBadge work={work} />
        </span>
      }
    />
  );
}

function Tasks({
  tasks,
  canWork,
  now,
}: {
  tasks: readonly CustomerTaskDto[];
  canWork: boolean;
  now: string;
}) {
  const t = useTranslations('customerPage.open');
  const words = useTranslations('customers.tasks');
  const { ask, changed } = useCustomerAsk();
  const complete = useCommand(completeTask);
  const cancel = useCommand(cancelTask);
  // The task whose button was pressed, so only its button shows the wait.
  const [busy, setBusy] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const nameOf = (task: CustomerTaskDto) =>
    [oneOf(TASK_KINDS, task.kind) ? words(`kind.${task.kind}`) : task.kind, task.title]
      .filter((part) => part !== null)
      .join(': ');
  return (
    <Section title={t('tasks')}>
      <PartFailure failure={complete.failure ?? cancel.failure} />
      <div ref={list}>
        <TodoList label={t('tasksLabel')}>
          {tasks.map((task) => (
            <TodoItem
              key={task.id}
              icon={<WaitsIcon />}
              title={nameOf(task)}
              {...(task.dueAt < now ? { lateText: t('late') } : {})}
              detail={
                <>
                  <span suppressHydrationWarning>
                    {t('due', { when: formatDateTime(task.dueAt) })}
                  </span>
                  {task.assigneeName === null
                    ? null
                    : `. ${t('forPerson', { name: task.assigneeName })}`}
                  {task.routedReason === null ? null : (
                    <span className="block">{words(`routed.${task.routedReason}`)}</span>
                  )}
                </>
              }
              {...(canWork
                ? {
                    action: (
                      <span className="flex gap-2">
                        <Button
                          variant="secondary"
                          pending={complete.pending && busy === task.id}
                          onClick={() => {
                            setBusy(task.id);
                            complete.run({ entityId: task.entityId, taskId: task.id }, () => {
                              toast.success(words('doneToast'));
                              changed();
                            });
                          }}
                        >
                          {t('done')}
                        </Button>
                        <PageMore
                          label={t('taskMore', { name: nameOf(task) })}
                          items={[
                            {
                              id: 'time',
                              label: t('changeTime'),
                              onSelect: () => {
                                ask(
                                  { kind: 'reschedule', task },
                                  list.current?.querySelector<HTMLElement>('button') ?? null,
                                );
                              },
                            },
                            {
                              id: 'cancel',
                              label: t('cancelTask'),
                              serious: true,
                              onSelect: () => {
                                setBusy(task.id);
                                cancel.run({ entityId: task.entityId, taskId: task.id }, () => {
                                  toast.success(words('cancelledToast'));
                                  changed();
                                });
                              },
                            },
                          ]}
                        />
                      </span>
                    ),
                  }
                : {})}
            />
          ))}
        </TodoList>
      </div>
    </Section>
  );
}

/** Who to call, by the lead a call to them is logged on. */
function Who({
  header,
  contact,
}: {
  header: CustomerHeaderDto;
  contact: CustomerOpenDto['contact'];
}) {
  const t = useTranslations('customerPage.open');
  const leads = useTranslations('leadsList');
  const { callLeadId, callBlock, entityId } = header;
  return (
    <Section title={t('who')}>
      {contact === null ? (
        <p className="text-text-muted">{t('noPerson')}</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium break-words">{contact.name}</p>
            <p className="text-text-muted text-body-dense">
              {callBlock !== null
                ? leads(`cannotCall.${callBlock}`)
                : contact.phoneLast4 === null
                  ? null
                  : t('endsIn', { digits: contact.phoneLast4 })}
            </p>
          </div>
          {callLeadId === null || callBlock !== null ? null : (
            <CallPerson href={leadPageHref(entityId, callLeadId)} name={contact.name} />
          )}
        </div>
      )}
    </Section>
  );
}

function Where({ site }: { site: CustomerOpenDto['site'] }) {
  const t = useTranslations('customerPage.open');
  const kinds = useTranslations('leads.siteType');
  const map = site === null ? undefined : mapHref(site);
  return (
    <Section title={t('where')}>
      {site === null ? (
        <p className="text-text-muted">{t('noPlace')}</p>
      ) : (
        <div className="flex flex-col items-start gap-1">
          <p className="font-medium">{kinds(site.type)}</p>
          <p className="text-text-muted break-words">
            {[site.address, site.village, site.district]
              .filter((part) => part !== null && part !== '')
              .join(', ')}
          </p>
          {map === undefined ? null : (
            <a
              href={map}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-text max-md:min-h-control-phone inline-flex items-center font-medium underline-offset-4 hover:underline"
            >
              {t('map')}
            </a>
          )}
        </div>
      )}
    </Section>
  );
}
