'use client';

import type { InboxItemDto } from '@shakti/contracts';
import { Button, Field, Input, Textarea } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LEAD_QUALIFICATION_FACTS } from '../../screens/contract-values';
import { customerHref } from '../../screens/customers';
import {
  actYourself,
  boxesOf,
  canCarryOut,
  groupOf,
  inboxHref,
  kindOf,
  lesserDecision,
  startingValue,
  suggestedQuote,
  type InboxDecision,
  type InboxDraft,
} from '../../screens/inbox';
import { boardHref } from '../../screens/lead-board';
import { projectHref } from '../../screens/projects';
import { quoteSuggestionHref } from '../../screens/quotes';
import { BesideHead, roomForBar } from '../assistants/beside-head';
import { DateTime, momentValues } from '../date-time';
import { ErrorFact, FailureMessage, useFieldFailure } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { useAssistantName } from './assistant-name';
import { useInboxWords } from './inbox-words';
import { WroteAgain } from './wrote-again';

/** AG1: a suggested quote's panel reads its figures when the item opens, so it is fetched with it. */
export const loadQuotePanel = () => import('./quote-suggestion-panel');
const QuoteSuggestionPanel = dynamic(() => loadQuotePanel().then((m) => m.QuoteSuggestionPanel));

const link = 'text-accent-text underline-offset-4 hover:underline';

/** The page the item is about: its project, or its customer; none when the viewer opens neither. */
export const recordOf = (item: InboxItemDto) =>
  item.project !== null
    ? { href: projectHref(item.entityId, item.project.projectId), name: 'openProject' as const }
    : item.accountId !== null
      ? { href: customerHref(item.accountId, item.entityId), name: 'openCustomer' as const }
      : undefined;

/** The quote builder filled in with a suggested quote. */
export const builderOf = (item: InboxItemDto) =>
  quoteSuggestionHref(item.entityId, item.subjectId, item.id);

/** What is wrong with a box before it is sent; each further try says it again. */
export interface BoxProblem {
  name: string;
  attempt: number;
}

/**
 * One item of the Agent Inbox, open beside the list (docs/03-roadmap-appendix/phase1.md §7.1):
 * whom it is about, what the assistant would do and why, the words a person may change where they
 * stand, and the buttons, which say what happens. What a person cannot change is read, never a box.
 * A customer's and an assistant's words are shown as text, never as markup.
 */
export function InboxItem({
  item,
  company,
  givesLeads = false,
  draft,
  onDraft,
  problem,
  failure,
  gone,
  onDecide,
}: {
  item: InboxItemDto;
  /** The company's name, when the inbox lists several companies. */
  company: string | undefined;
  /** The person may give a lead to somebody. */
  givesLeads?: boolean;
  /** What the person typed, kept by the page while another item is open. */
  draft: InboxDraft;
  onDraft: (name: string, value: string) => void;
  problem: BoxProblem | undefined;
  /** Why the last answer did not go through. */
  failure: CommandFailure | undefined;
  /** It has left the inbox while it was open: it can be read, and nothing decided. */
  gone: boolean;
  onDecide: (decision: InboxDecision) => void;
}) {
  const t = useTranslations('agentInbox');
  const words = useInboxWords();
  const assistant = useAssistantName();
  const kind = kindOf(groupOf(item));
  const yourself = actYourself(item);
  const quote = suggestedQuote(item);
  const record = recordOf(item);
  const agent = assistant(item.agent);
  const project = words.projectOf(item);
  const lesser = lesserDecision(item);
  const own = quote ? { href: builderOf(item), name: 'openQuote' as const } : record;
  return (
    <div className={`flex min-w-0 flex-col gap-5 ${gone ? '' : roomForBar}`}>
      <BesideHead
        title={words.whom(item)}
        under={
          <>
            <p className="flex flex-wrap gap-x-3">
              {company === undefined ? null : <span>{company}</span>}
              {project === null ? null : <span>{project}</span>}
              {record === undefined || (yourself && !quote) ? null : (
                <Link href={record.href} className={link}>
                  {t(`item.${record.name}`)}
                </Link>
              )}
            </p>
            <p className="text-text-muted text-body-dense [&_time]:whitespace-nowrap">
              {agent === null ? null : `${t('item.suggests', { agent })}. `}
              {t.rich(
                item.kind === 'routed_work' ? 'item.passedOn' : 'item.suggested',
                momentValues(item.createdAt),
              )}
            </p>
          </>
        }
        actions={
          gone ? undefined : (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  onDecide(lesser);
                }}
              >
                {yourself && item.kind !== 'routed_work'
                  ? t('item.notNeeded')
                  : t(`kinds.${kind}.reject`)}
              </Button>
              {yourself ? (
                own === undefined ? null : (
                  <Button asChild>
                    <Link href={own.href}>{t(`item.${own.name}`)}</Link>
                  </Button>
                )
              ) : canCarryOut(item) ? (
                <Button
                  onClick={() => {
                    onDecide('approve');
                  }}
                >
                  {t(`kinds.${kind}.approve`)}
                </Button>
              ) : null}
            </>
          )
        }
      />
      {gone ? (
        <NoticeBand
          tone="plain"
          title={t('list.gone')}
          action={
            <Link href={inboxHref({ view: 'decided' })} className={link}>
              {t('list.seeDecided')}
            </Link>
          }
        />
      ) : null}
      {item.refusalReason === null ? null : (
        <NoticeBand
          tone="plain"
          title={t('item.refusedEarlier')}
          detail={<ErrorFact reason={item.refusalReason} />}
        />
      )}
      <Holds
        item={item}
        draft={draft}
        onDraft={onDraft}
        problem={problem}
        failure={failure}
        fixed={gone}
      />
      {gone ? null : (
        <p className="text-text-muted">
          {yourself && item.kind !== 'routed_work'
            ? t('item.yourself')
            : item.visitEnded
              ? null
              : item.kind === 'routed_work' && item.subjectType === 'opportunity'
                ? t.rich(givesLeads ? 'kinds.passed.leadGives' : 'kinds.passed.leadHappens', {
                    board: (chunks) => (
                      <Link
                        href={boardHref({
                          entityId: item.entityId,
                          pipelineKey: item.segment ?? undefined,
                          show: 'open',
                        })}
                        // In a sentence a colour alone does not make a link (WCAG 1.4.1).
                        className="text-accent-text underline underline-offset-4"
                      >
                        {chunks}
                      </Link>
                    ),
                  })
                : t(`kinds.${kind}.happens`)}
        </p>
      )}
    </div>
  );
}

/** What the item holds: what the customer wrote, the facts, then the boxes a person may change. */
function Holds({
  item,
  draft,
  onDraft,
  problem,
  failure,
  fixed,
}: {
  item: InboxItemDto;
  draft: InboxDraft;
  onDraft: (name: string, value: string) => void;
  problem: BoxProblem | undefined;
  failure: CommandFailure | undefined;
  /** Nothing can be decided any more, so no box can be typed in. */
  fixed: boolean;
}) {
  const t = useTranslations('agentInbox');
  // The words first, then the times.
  const boxes = boxesOf(item).toSorted(
    (a, b) => Number(b.kind === 'text') - Number(a.kind === 'text'),
  );
  // A call is its words and its time; who makes it stands under them.
  const factsLast = item.actionType === 'crm.task.create';
  const { fieldError, formFailure } = useFieldFailure(
    failure,
    boxes.map((f) => `changes.${f.name}`),
  );
  const ended = useTranslations('agents.inbox');
  const errorOf = (name: string): ReactNode =>
    problem?.name === name ? (
      <BoxError key={problem.attempt} name={name} />
    ) : (
      fieldError(`changes.${name}`)
    );
  return (
    <>
      <FailureMessage failure={formFailure} />
      {item.visitEnded && item.answers === null ? (
        <NoticeBand tone="plain" title={ended('visitEnded')} />
      ) : null}
      {item.kind === 'routed_work' ? <PassedOn item={item} /> : null}
      <Answered item={item} />
      <WroteAgain item={item} live newTab />
      {suggestedQuote(item) ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-h3">{t('item.quoteHeading')}</h3>
          <QuoteSuggestionPanel item={item} />
          {actYourself(item) || fixed ? null : (
            <p>
              <Link href={builderOf(item)} className={link}>
                {t('item.changeQuote')}
              </Link>
            </p>
          )}
        </div>
      ) : null}
      {factsLast ? null : <ItemFacts item={item} />}
      {boxes.map((field) => (
        <Box
          key={field.name}
          itemId={item.id}
          field={field}
          value={draft[field.name] ?? startingValue(field)}
          error={errorOf(field.name)}
          fixed={fixed}
          onChange={(value) => {
            onDraft(field.name, value);
          }}
        />
      ))}
      {factsLast ? <ItemFacts item={item} /> : null}
    </>
  );
}

/** The sentence under an empty box; it moves the focus there and is read out. */
function BoxError({ name }: { name: string }) {
  const t = useTranslations('agentInbox.item');
  return (
    <span
      role="alert"
      ref={(line) => {
        const at = line?.closest('[id$="-error"]')?.id.slice(0, -'-error'.length);
        if (at !== undefined) document.getElementById(at)?.focus();
      }}
    >
      {t(name === 'body' ? 'noReply' : 'noTime')}
    </span>
  );
}

/** What stands of an enquiry that was passed on, before its facts. */
function PassedOn({ item }: { item: InboxItemDto }) {
  return <p className="font-medium">{useInboxWords().passedSays(item)}</p>;
}

/** The customer's own words above the reply, as text and never as markup. */
function Answered({ item }: { item: InboxItemDto }) {
  const t = useTranslations('agentInbox');
  if (item.answers === null) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-h3">{t('item.customerWrote')}</h3>
      <div className="bg-surface-2 max-w-form flex flex-col gap-1 rounded-lg px-4 py-3">
        <p className="break-words whitespace-pre-line">{item.answers.body ?? t('list.noWords')}</p>
        <p className="text-text-muted text-caption">
          <DateTime value={item.answers.sentAt} />
        </p>
      </div>
    </section>
  );
}

function Box({
  itemId,
  field,
  value,
  error,
  fixed,
  onChange,
}: {
  itemId: string;
  field: InboxItemDto['fields'][number];
  value: string;
  error: ReactNode;
  fixed: boolean;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('agentInbox.item');
  const id = `inbox-${itemId}-${field.name}`;
  if (field.kind === 'date_time') {
    const label =
      field.name === 'startsAt' ? t('start') : field.name === 'endsAt' ? t('end') : t('when');
    return (
      <Field id={id} label={label} helper={t('timeHelper')} error={error} className="max-w-2xs">
        <Input
          type="datetime-local"
          value={value}
          disabled={fixed}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </Field>
    );
  }
  if (field.name === 'body') {
    const max = field.maxLength ?? 600;
    return (
      <Field id={id} label={t('replyWords')} helper={t('replyHelper', { max })} error={error}>
        <Textarea
          value={value}
          maxLength={max}
          rows={6}
          disabled={fixed}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      </Field>
    );
  }
  const max = field.maxLength ?? 80;
  return (
    <Field id={id} label={t('whatToDo')} helper={t('whatHelper', { max })} error={error}>
      <Input
        value={value}
        maxLength={max}
        autoComplete="off"
        disabled={fixed}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}

/** What a person reads and cannot change here, by its kind. */
export function ItemFacts({ item }: { item: InboxItemDto }) {
  const t = useTranslations('agentInbox.item');
  const labels = useTranslations('qualification.facts');
  const words = useInboxWords();
  const { project, details } = item;
  if (details?.kind === 'same_enquiry') return <TwoLeads item={item} leads={details.leads} />;
  const saved =
    details?.kind === 'qualification'
      ? LEAD_QUALIFICATION_FACTS.flatMap((name) => {
          const value = details.facts[name];
          return value === undefined
            ? []
            : [{ id: name, label: labels(name), value: String(value) }];
        })
      : [];
  const facts: { id: string; label: string; value: ReactNode }[] = [];
  const add = (id: string, label: string, value: ReactNode) => {
    if (value !== null && value !== '') facts.push({ id, label, value });
  };
  const has = (name: string) => item.summary.some((s) => s.name === name);
  if (project !== null) {
    add('step', t('step'), words.stepOf(project));
    if (project.daysLate !== null) {
      add('late', t('late'), t('days', { count: project.daysLate }));
      add('runs', t('runs'), project.ownerName ?? t('runsNobody'));
    }
    if (project.missing.length > 0) add('missing', t('missing'), words.missingOf(project));
  } else if (has('stepKey')) add('step', t('step'), words.fact(item, 'stepKey'));
  if (has('assigneeId')) {
    add('for', t('forPerson'), words.fact(item, 'assigneeId') ?? t('nobody'));
  }
  if (has('kind')) add('kind', t('taskKind'), words.fact(item, 'kind'));
  if (has('ownerId')) add('to', t('goesTo'), words.fact(item, 'ownerId') ?? t('nobody'));
  if (has('engineerId')) add('engineer', t('engineer'), words.fact(item, 'engineerId'));
  if (has('crewId')) add('crew', t('crew'), words.fact(item, 'crewId'));
  if (project?.travelMin != null) {
    add('trip', t('trip'), t('minutes', { count: project.travelMin }));
  }
  if (has('templateName')) add('template', t('template'), words.fact(item, 'templateName'));
  if (has('occasion')) add('reason', t('reason'), words.fact(item, 'occasion'));
  add('interest', t('interest'), words.segmentOf(item));
  add('note', t('note'), item.note);
  // What the person does not change from here is read, times and words too.
  if (boxesOf(item).length === 0 && !suggestedQuote(item)) {
    for (const field of item.fields) {
      if (field.value === null) continue;
      if (field.kind === 'date_time') {
        const name = field.name === 'startsAt' ? 'start' : field.name === 'endsAt' ? 'end' : 'when';
        add(field.name, t(name), <DateTime value={field.value} />);
      } else if (field.kind === 'text') {
        const name = field.name === 'body' ? 'replyWords' : 'whatToDo';
        add(field.name, t(name), <span className="whitespace-pre-line">{field.value}</span>);
      }
    }
  }
  const consent = item.consentChannel;
  if (facts.length === 0 && saved.length === 0 && consent === null) return null;
  return (
    <div className="max-w-form flex flex-col gap-4">
      {saved.length === 0 ? null : (
        <section className="flex flex-col gap-3">
          <h3 className="text-h3">{t('willSave')}</h3>
          <div className="max-w-md">
            <Facts items={saved} />
          </div>
        </section>
      )}
      {facts.length === 0 ? null : (
        <div className="max-w-md">
          <Facts items={facts} />
        </div>
      )}
      {/* A consent the form captured came with the enquiry and is recorded on the customer. */}
      {consent === null ? null : <p>{t('consent', { channel: consent })}</p>}
    </div>
  );
}

/** The two leads a suggestion would put forward as one, as far as the viewer reads them. */
function TwoLeads({
  item,
  leads,
}: {
  item: InboxItemDto;
  leads: Extract<NonNullable<InboxItemDto['details']>, { kind: 'same_enquiry' }>['leads'];
}) {
  const t = useTranslations('agentInbox.item');
  return (
    <section className="max-w-form flex flex-col gap-3">
      <h3 className="text-h3">{t('twoLeads')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {leads.map((lead, at) => (
          <div
            key={lead.opportunityId}
            className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
          >
            <h4 className="font-semibold">{t('lead', { number: at + 1 })}</h4>
            <Facts
              layout="stacked"
              items={[
                { id: 'stage', label: t('stage'), value: lead.stageName },
                { id: 'owner', label: t('owner'), value: lead.ownerName ?? t('nobody') },
                { id: 'since', label: t('since'), value: <DateTime value={lead.createdAt} /> },
              ]}
            />
          </div>
        ))}
      </div>
      {leads.length === 1 && item.accountId !== null ? (
        <p className="text-text-muted">{t('twoLeadsNote')}</p>
      ) : null}
    </section>
  );
}
