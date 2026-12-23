'use client';

import type { InboxDecisionDto, InboxItemDto, InboxPageDto } from '@shakti/contracts';
import {
  Button,
  EmptyState,
  StatusBadge,
  toast,
  useFocusTargets,
  type FocusTargets,
} from '@shakti/ui';
import type { ErrorKey } from '../../i18n/types';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import {
  approveSuggestion,
  completeRoutedWork,
  dismissSuggestion,
  listInbox,
  rejectSuggestion,
} from '../../actions/agents';
import {
  actionTypeName,
  agentFieldName,
  agentSummaryName,
  inboxKeyAction,
} from '../../screens/agents';
import {
  AGENT_ROLES,
  agentNameKey,
  SEGMENTS,
  TASK_KINDS,
  TEMPLATE_OCCASION_VALUES,
} from '../../screens/contract-values';
import { customerHref, isOneOf } from '../../screens/customers';
import { DOCUMENT_REQUIREMENT_KEYS, DOCUMENT_STEPS } from '../../screens/document-values';
import { projectHref } from '../../screens/projects';
import { quoteSuggestionHref } from '../../screens/quotes';
import { DateTime, momentValues } from '../date-time';
import type { DecisionQuestion } from '../screens/decision-dialog';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';
import { useWroteAgain, WroteAgain } from './wrote-again';

/** The edit dialog loads when first opened, so the list itself stays light. */
const EditSuggestionDialog = dynamic(() =>
  import('./edit-suggestion-dialog').then((m) => m.EditSuggestionDialog),
);

/** The question a deciding key asks loads when a key first asks it. */
const DecisionDialog = dynamic(() =>
  import('../screens/decision-dialog').then((m) => m.DecisionDialog),
);

/** AG1: a suggested quote's panel reads its figures when the card renders, so it loads with it. */
const QuoteSuggestionPanel = dynamic(() =>
  import('./quote-suggestion-panel').then((m) => m.QuoteSuggestionPanel),
);

/**
 * AG1: the Sizing & Quote agent's suggested quote, which opens in the quote builder rather than
 * the edit dialog: filled in at Suggest, and in its suggestion mode under Needs approval.
 */
const suggestedQuote = (item: InboxItemDto): boolean =>
  item.actionType === 'sales.quote.create' && item.subjectType === 'opportunity';

/** The quote builder filled in with a suggested quote. */
const builderOf = (item: InboxItemDto) =>
  quoteSuggestionHref(item.entityId, item.subjectId, item.id);

const PAGE_SIZE = 50;

/** A decision a card takes: Needs approval ones are approved or rejected, Suggest ones dismissed. */
type Decision = 'approve' | 'reject' | 'dismiss';

/** Typing in a field, or a key on a control that uses it, is never a shortcut. */
function typing(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * Whether the person acts on the item themselves rather than deciding on it: a Suggest suggestion,
 * or routed work (an enquiry passed to them), which D marks done.
 */
const actYourself = (item: InboxItemDto): boolean =>
  item.kind === 'routed_work' || item.autonomy === 'suggest';

/**
 * Whether a key's decision applies to the item: approve and reject, or dismiss, by autonomy; never
 * the approval of a reply about a visit of a project that has ended.
 */
const fits = (item: InboxItemDto, decision: Decision): boolean =>
  actYourself(item) === (decision === 'dismiss') && !(decision === 'approve' && item.visitEnded);

/** Whom or what a suggestion is for, in one line: its project, or its customer. */
function useSubjectLine(): (item: InboxItemDto) => string {
  const t = useTranslations('agents');
  return (item) => {
    if (item.subjectType === 'project') {
      return item.project === null
        ? t('inbox.forUnknownProject')
        : t('inbox.forProject', { project: item.project.projectNo });
    }
    return item.subjectName === null
      ? t('inbox.forUnknown')
      : t('inbox.forCustomer', { customer: item.subjectName });
  };
}

/** Routed work's heading: a qualified lead names the lead, an enquiry names the customer. */
function useRoutedTitle(): (item: InboxItemDto) => string {
  const t = useTranslations('agents');
  return (item) =>
    item.subjectName === null
      ? t('inbox.routedUnknown')
      : t(item.subjectType === 'opportunity' ? 'inbox.handoverFor' : 'inbox.routedFor', {
          customer: item.subjectName,
        });
}

/**
 * The Agent Inbox (docs/03-roadmap-appendix/phase1.md §7.1): the caller's open suggestions, newest first.
 * Keyboard first: J and K (or the arrow keys) move between suggestions; on one that needs approval
 * A asks to approve, E opens Edit and R asks to reject; on one for the person to act on themselves
 * (Suggest) O opens the customer and D asks to dismiss it. A key never decides: it opens the
 * question, which a second press answers (WCAG 2.2, 2.1.4), while a card's own button decides at
 * once. A key acts on the card that holds the focus, never on a remembered place in the list, which
 * may have changed since. A decision runs as the caller, then the suggestion leaves the list and the
 * count in the top bar is read again. Each card keeps its own idempotency keys.
 */
export function InboxScreen({
  initial,
  companies,
}: {
  initial: InboxPageDto;
  companies: Record<number, string>;
}) {
  const t = useTranslations('agents');
  const common = useTranslations('common');
  const router = useRouter();
  // `active` is the card Tab reaches; `decided` counts the cards that left after a decision.
  const [{ items, active, decided }, setList] = useState({
    items: initial.items,
    active: initial.items[0]?.id,
    decided: 0,
  });
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [editing, setEditing] = useState<InboxItemDto | undefined>();
  const [asking, setAsking] = useState<{ item: InboxItemDto; decision: Decision } | undefined>();
  const more = useQuery<InboxPageDto>();
  const cards = useFocusTargets<string>();
  const editButtons = useFocusTargets<string>();
  const decisions = useRef(new Map<string, (decision: Decision) => void>());
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const severalCompanies = Object.keys(companies).length > 1;
  const companyOf = (item: InboxItemDto) =>
    severalCompanies ? companies[item.entityId] : undefined;
  const subjectLine = useSubjectLine();
  const routedTitle = useRoutedTitle();

  /** Where the person goes on: the card Tab reaches, or the heading of an empty list. */
  const place = useCallback(
    () => list.current?.querySelector<HTMLElement>('li[tabindex="0"]') ?? heading.current,
    [],
  );

  // A decided card that held the focus passes it on. One the person had left, for another card or
  // for a question about one, leaves their focus alone.
  useEffect(() => {
    const held = document.activeElement;
    if (decided > 0 && (held === null || held === document.body)) place()?.focus();
  }, [decided, place]);

  function activate(id: string) {
    setList((now) => (now.active === id ? now : { ...now, active: id }));
  }

  /**
   * The item a question or an edit is about, as the list has it now: either closes when its card
   * has gone.
   */
  const listed = (item: InboxItemDto | undefined) => items.find((i) => i.id === item?.id);
  const asked = listed(asking?.item);
  const edited = listed(editing);
  useWroteAgain(items, asked ?? edited, (change) => {
    setList((now) => {
      const next = change(now.items);
      return next === now.items ? now : { ...now, items: next };
    });
  });

  /** The decided item leaves the list as it is now, which may have changed since it was sent. */
  function leave(item: InboxItemDto, message: string) {
    setList((now) => {
      const at = now.items.findIndex((i) => i.id === item.id);
      const rest = now.items.filter((i) => i.id !== item.id);
      return {
        items: rest,
        active: now.active === item.id ? rest[Math.min(at, rest.length - 1)]?.id : now.active,
        decided: now.decided + 1,
      };
    });
    toast.success(message);
    router.refresh();
  }

  /** What a deciding key asks: the decision, on which suggestion and for whom. */
  function questionOf(item: InboxItemDto, decision: Decision): DecisionQuestion {
    if (item.kind === 'routed_work') {
      return {
        title: t('inbox.ask.doneTitle'),
        intro: t('inbox.ask.doneIntro', { work: routedTitle(item) }),
        confirm: t('inbox.routedComplete'),
      };
    }
    const action = actionTypeName(item.actionType);
    const suggestion = `${
      action === undefined ? t('outcome.proposed') : t(`actionTypes.${action}`)
    }. ${subjectLine(item)}`;
    return {
      title: t(`inbox.ask.${decision}Title`),
      intro: t(`inbox.ask.${decision}Intro`, { suggestion }),
      confirm: t(`inbox.${decision}`),
    };
  }

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (typing(event.target)) return;
    const action = inboxKeyAction(event);
    const target = event.target as Node;
    const at = items.findIndex((i) => cards.get(i.id)[0]?.contains(target));
    const item = items[at];
    if (action === undefined || item === undefined) return;
    event.preventDefault();
    if (action === 'next' || action === 'previous') {
      const to = items[action === 'next' ? at + 1 : at - 1] ?? item;
      cards.get(to.id)[0]?.focus();
    } else if (action === 'edit') {
      if (actYourself(item) || item.fields.length === 0 || item.visitEnded) return;
      if (suggestedQuote(item)) router.push(builderOf(item));
      else setEditing(item);
    } else if (action === 'open') {
      // AG2: an Orchestrator suggestion opens its project.
      if (item.project !== null) router.push(projectHref(item.entityId, item.project.projectId));
      else if (item.accountId !== null) router.push(customerHref(item.accountId, item.entityId));
    } else if (fits(item, action)) setAsking({ item, decision: action });
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className="sr-only">
        {t('inbox.caption')}
      </h2>
      <p className="text-text-muted text-sm">{t('inbox.keys')}</p>
      {items.length === 0 ? (
        <EmptyState message={t('inbox.empty')} />
      ) : (
        <ul
          ref={list}
          aria-label={t('inbox.caption')}
          className="flex flex-col gap-3"
          onKeyDown={onKeyDown}
        >
          {items.map((item) =>
            item.kind === 'routed_work' ? (
              <RoutedCard
                key={item.id}
                item={item}
                focusable={item.id === active}
                company={companyOf(item)}
                cards={cards}
                decisions={decisions}
                onFocus={() => {
                  activate(item.id);
                }}
                onDone={() => {
                  leave(item, t('inbox.routedDone'));
                }}
              />
            ) : (
              <InboxCard
                key={item.id}
                item={item}
                focusable={item.id === active}
                company={companyOf(item)}
                cards={cards}
                editButtons={editButtons}
                decisions={decisions}
                onFocus={() => {
                  activate(item.id);
                }}
                onEdit={() => {
                  setEditing(item);
                }}
                onDecided={(decision) => {
                  leave(item, t(`inbox.${decision.state}`));
                }}
              />
            ),
          )}
        </ul>
      )}
      {cursor === null ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={() => {
            more.load(
              () => listInbox({ limit: PAGE_SIZE, cursor }),
              (page) => {
                setList((now) => {
                  const added = page.items.filter((i) => !now.items.some((a) => a.id === i.id));
                  return {
                    ...now,
                    items: [...now.items, ...added],
                    active: now.active ?? added[0]?.id,
                  };
                });
                setCursor(page.nextCursor);
              },
            );
          }}
        >
          {t('inbox.loadMore')}
        </Button>
      )}
      <FailureMessage failure={more.failure} />
      {asking === undefined || asked === undefined ? null : (
        <DecisionDialog
          question={questionOf(asked, asking.decision)}
          returnFocusTo={() => [cards.get(asked.id), place()]}
          onConfirm={() => {
            setAsking(undefined);
            decisions.current.get(asked.id)?.(asking.decision);
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        >
          <Facts item={asked} company={companyOf(asked)} live />
        </DecisionDialog>
      )}
      {edited === undefined ? null : (
        <EditSuggestionDialog
          item={edited}
          closeLabel={common('close')}
          returnFocusTo={() => [editButtons.get(edited.id), cards.get(edited.id), place()]}
          onDecided={(decision) => {
            setEditing(undefined);
            leave(edited, t(`inbox.${decision.state}`));
          }}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </div>
  );
}

/**
 * One suggestion: what it would do, read-only (who the task is for, its kind) and the fields a
 * person may change, with its own decisions, so each card's idempotency keys are its own and a
 * failure on one card never reuses another's key.
 */
export function InboxCard({
  item,
  focusable,
  company,
  cards,
  editButtons,
  decisions,
  onFocus,
  onEdit,
  onDecided,
}: {
  item: InboxItemDto;
  focusable: boolean;
  /** The company's name, when the inbox lists several companies. */
  company: string | undefined;
  cards: FocusTargets<string>;
  editButtons: FocusTargets<string>;
  decisions: RefObject<Map<string, (decision: Decision) => void>>;
  onFocus: () => void;
  onEdit: () => void;
  onDecided: (decision: InboxDecisionDto) => void;
}) {
  const t = useTranslations('agents');
  // AU1: the sentence of a refused execution's reason.
  const errors = useTranslations('errors');
  const approve = useCommand(approveSuggestion);
  const reject = useCommand(rejectSuggestion);
  const dismiss = useCommand(dismissSuggestion);
  const pending = approve.pending || reject.pending || dismiss.pending;
  const commands = { approve, reject, dismiss };
  const action = actionTypeName(item.actionType);
  const titleId = `inbox-item-${item.id}`;
  const yourself = actYourself(item);
  const quote = suggestedQuote(item);
  const subjectLine = useSubjectLine();

  function run(decision: Decision) {
    if (pending || !fits(item, decision)) return;
    commands[decision].run({ entityId: item.entityId, itemId: item.id }, onDecided);
  }

  // The list's keyboard reaches this card's decisions through the shared map, kept current.
  useEffect(() => {
    const map = decisions.current;
    map.set(item.id, run);
    return () => {
      map.delete(item.id);
    };
  });

  const agent = AGENT_ROLES.find((a) => a === item.agent);
  const agentName =
    agent === undefined ? t('admin.columns.agent') : t(`names.${agentNameKey(agent)}`);
  const project = item.project;
  const openCustomer =
    project !== null ? (
      <Link
        href={projectHref(item.entityId, project.projectId)}
        aria-keyshortcuts={yourself ? 'O' : undefined}
        className="text-accent-text underline-offset-4 hover:underline"
      >
        {t('inbox.openProject')}
      </Link>
    ) : item.accountId === null ? null : (
      <Link
        href={customerHref(item.accountId, item.entityId)}
        aria-keyshortcuts={yourself ? 'O' : undefined}
        className="text-accent-text underline-offset-4 hover:underline"
      >
        {t('inbox.openCustomer')}
      </Link>
    );

  return (
    <li
      ref={cards.ref(item.id)}
      tabIndex={focusable ? 0 : -1}
      aria-labelledby={titleId}
      onFocus={onFocus}
      className="border-border bg-surface focus-visible:outline-focus flex flex-col gap-3 rounded-lg border p-4 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-text-muted text-sm">{t('inbox.suggests', { agent: agentName })}</p>
          <h3 id={titleId} className="text-h3">
            {action === undefined ? t('outcome.proposed') : t(`actionTypes.${action}`)}
          </h3>
        </div>
        {item.autonomy === null ? null : (
          <StatusBadge tone="info">{t(`autonomy.${item.autonomy}`)}</StatusBadge>
        )}
      </div>
      {item.refusalReason === null ? null : (
        <div role="note" className="border-border bg-surface-2 rounded-md border p-3 text-sm">
          <p>{t('inbox.refused')}</p>
          <p className="text-text-muted">
            {errors(
              errors.has(item.refusalReason as ErrorKey)
                ? (item.refusalReason as ErrorKey)
                : 'internal',
            )}
          </p>
        </div>
      )}
      {item.visitEnded ? (
        <p role="note" className="border-border bg-surface-2 rounded-md border p-3 text-sm">
          {t('inbox.visitEnded')}
        </p>
      ) : null}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{subjectLine(item)}</span>
        {yourself ? null : openCustomer}
      </p>
      {quote ? <QuoteSuggestionPanel item={item} /> : null}
      <SuggestionFacts item={item} company={company} />
      {yourself ? <p className="text-text-muted text-sm">{t('inbox.actYourself')}</p> : null}
      <FailureMessage failure={approve.failure ?? reject.failure ?? dismiss.failure} />
      <div className="flex flex-wrap items-center gap-3">
        {yourself ? (
          <>
            {quote ? (
              <Link
                href={builderOf(item)}
                className="text-accent-text underline-offset-4 hover:underline"
              >
                {t('quotePanel.openBuilder')}
              </Link>
            ) : null}
            {openCustomer}
            <Button
              size="sm"
              variant="secondary"
              aria-keyshortcuts="D"
              pending={dismiss.pending}
              onClick={() => {
                run('dismiss');
              }}
            >
              {t('inbox.dismiss')}
            </Button>
          </>
        ) : (
          <>
            {item.visitEnded ? null : (
              <Button
                size="sm"
                aria-keyshortcuts="A"
                pending={approve.pending}
                onClick={() => {
                  run('approve');
                }}
              >
                {t('inbox.approve')}
              </Button>
            )}
            {item.fields.length === 0 || item.visitEnded ? null : quote ? (
              <Button asChild size="sm" variant="secondary" aria-keyshortcuts="E">
                <Link ref={editButtons.ref(item.id)} href={builderOf(item)}>
                  {t('quotePanel.change')}
                </Link>
              </Button>
            ) : (
              <Button
                ref={editButtons.ref(item.id)}
                size="sm"
                variant="secondary"
                aria-keyshortcuts="E"
                disabled={pending}
                onClick={onEdit}
              >
                {t('inbox.edit')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-keyshortcuts="R"
              pending={reject.pending}
              onClick={() => {
                run('reject');
              }}
            >
              {t('inbox.reject')}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

/** What an item holds, on its card and in the question a key asks about it. */
interface FactsProps {
  item: InboxItemDto;
  /** The company's name, when the inbox lists several companies. */
  company: string | undefined;
  /** Whether what comes while the facts are open is read out, as in the question. */
  live?: boolean;
}

/** An item's facts, so a question tells it apart from another of its kind for the same customer. */
const Facts = (props: FactsProps) =>
  props.item.kind === 'routed_work' ? <RoutedFacts {...props} /> : <SuggestionFacts {...props} />;

/**
 * What a suggestion would do: who it is for, its kind, the message it answers and the fields a
 * person may change, then when it came. A suggested quote's own figures are in its panel instead.
 */
function SuggestionFacts({ item, company, live = false }: FactsProps) {
  const t = useTranslations('agents');
  const customers = useTranslations('customers');
  const documents = useTranslations('documents');
  return (
    <>
      <dl
        hidden={suggestedQuote(item)}
        className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"
      >
        {item.summary.map((entry) => {
          const name = agentSummaryName(entry.name);
          let shown: string;
          if (entry.value === null) shown = t('inbox.noValue');
          else if (entry.kind === 'person') shown = entry.label ?? t('inbox.someone');
          else if (entry.kind === 'template') shown = entry.label ?? entry.value;
          else if (entry.kind === 'crew') shown = entry.label ?? t('inbox.noValue');
          else if (entry.name === 'stepKey' && isOneOf(DOCUMENT_STEPS, entry.value)) {
            shown = documents(`step.${entry.value}`);
          } else if (entry.name === 'kind' && isOneOf(TASK_KINDS, entry.value)) {
            shown = customers(`tasks.kind.${entry.value}`);
          } else if (entry.name === 'occasion' && isOneOf(TEMPLATE_OCCASION_VALUES, entry.value)) {
            shown = t(`inbox.occasion.${entry.value}`);
          } else shown = entry.value;
          return (
            <div key={entry.name} className="contents">
              <dt className="text-text-muted">
                {name === undefined ? entry.name : t(`inbox.summary.${name}`)}
              </dt>
              <dd>{shown}</dd>
            </div>
          );
        })}
        {item.project === null ? null : <ProjectFacts project={item.project} />}
        {/* The customer's own words, shown as text and never as markup. */}
        {item.answers === null ? null : (
          <div className="contents">
            <dt className="text-text-muted">{t('inbox.answers')}</dt>
            <dd className="break-words whitespace-pre-line">
              {item.answers.body ?? t('inbox.answersFile')}
              <span className="text-text-muted block">
                <DateTime value={item.answers.sentAt} />
              </span>
            </dd>
          </div>
        )}
        {item.fields.map((field) => {
          const name = agentFieldName(field.name);
          return (
            <div key={field.name} className="contents">
              <dt className="text-text-muted">
                {name === undefined ? field.name : t(`fields.${name}`)}
              </dt>
              <dd>
                {field.value === null ? (
                  t('inbox.noValue')
                ) : field.kind === 'date_time' ? (
                  <DateTime value={field.value} />
                ) : (
                  field.value
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <WroteAgain item={item} live={live} />
      <p className="text-text-muted text-sm">
        {t.rich('inbox.received', momentValues(item.createdAt))}
        {company === undefined ? null : ` · ${t('inbox.companyLine', { company })}`}
      </p>
    </>
  );
}

/** What routed work brings: its interest, its note and any consent, then when it was passed on. */
function RoutedFacts({ item, company }: FactsProps) {
  const t = useTranslations('agents');
  const segments = useTranslations('activity.values.segment');
  const segment = SEGMENTS.find((s) => s === item.segment);
  return (
    <>
      {segment === undefined && item.note === null ? null : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {segment === undefined ? null : (
            <div className="contents">
              <dt className="text-text-muted">{t('inbox.routedInterest')}</dt>
              <dd>{segments(segment)}</dd>
            </div>
          )}
          {item.note === null ? null : (
            <div className="contents">
              <dt className="text-text-muted">{t('inbox.routedNote')}</dt>
              <dd>{item.note}</dd>
            </div>
          )}
        </dl>
      )}
      {/* A consent the form captured came with the enquiry and is recorded on the customer. */}
      {item.consentChannel === null ? null : (
        <p className="text-sm">{t('inbox.routedConsent', { channel: item.consentChannel })}</p>
      )}
      <p className="text-text-muted text-sm">
        {t.rich('inbox.routedReceived', momentValues(item.createdAt))}
        {company === undefined ? null : ` · ${t('inbox.companyLine', { company })}`}
      </p>
    </>
  );
}

/**
 * AG2: what an Orchestrator suggestion about a project shows beside its own inputs: the step, the
 * days an alert's step is late and who runs the project, the papers a request asks for in the
 * catalogue's words, and the trip to a visit. Only the facts the inbox read are shown.
 */
function ProjectFacts({ project }: { project: NonNullable<InboxItemDto['project']> }) {
  const t = useTranslations('agents');
  const documents = useTranslations('documents');
  const step =
    project.stepTitle ??
    (project.stepKey !== null && isOneOf(DOCUMENT_STEPS, project.stepKey)
      ? documents(`step.${project.stepKey}`)
      : project.stepKey);
  const rows: { key: string; label: string; value: string }[] = [];
  if (step !== null) rows.push({ key: 'step', label: t('inbox.project.step'), value: step });
  if (project.daysLate !== null) {
    rows.push({
      key: 'late',
      label: t('inbox.project.daysLate'),
      value: t('inbox.project.days', { count: project.daysLate }),
    });
    rows.push({
      key: 'owner',
      label: t('inbox.project.owner'),
      value: project.ownerName ?? t('inbox.project.noOwner'),
    });
  }
  if (project.missing.length > 0) {
    rows.push({
      key: 'missing',
      label: t('inbox.project.missing'),
      value: project.missing
        .map((k) => (isOneOf(DOCUMENT_REQUIREMENT_KEYS, k) ? documents(`requirement.${k}`) : k))
        .join(', '),
    });
  }
  if (project.travelMin !== null) {
    rows.push({
      key: 'trip',
      label: t('inbox.project.trip'),
      value: t('inbox.project.minutes', { count: project.travelMin }),
    });
  }
  return (
    <>
      {rows.map((row) => (
        <div key={row.key} className="contents">
          <dt className="text-text-muted">{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </>
  );
}

/**
 * Routed work (docs/03-roadmap-appendix/phase1.md §8.1): an enquiry a colleague took for a customer the person
 * looks after, with its interest, note and any consent that came with it, to act on from the customer's page; Done (D) takes it
 * out of the inbox.
 */
export function RoutedCard({
  item,
  focusable,
  company,
  cards,
  decisions,
  onFocus,
  onDone,
}: {
  item: InboxItemDto;
  focusable: boolean;
  /** The company's name, when the inbox lists several companies. */
  company: string | undefined;
  cards: FocusTargets<string>;
  decisions: RefObject<Map<string, (decision: Decision) => void>>;
  onFocus: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('agents');
  const complete = useCommand(completeRoutedWork);
  const routedTitle = useRoutedTitle();
  const titleId = `inbox-item-${item.id}`;

  function run(decision: Decision) {
    if (complete.pending || decision !== 'dismiss') return;
    complete.run({ entityId: item.entityId, itemId: item.id }, onDone);
  }

  // The list's keyboard reaches this card's Done through the shared map, kept current.
  useEffect(() => {
    const map = decisions.current;
    map.set(item.id, run);
    return () => {
      map.delete(item.id);
    };
  });

  return (
    <li
      ref={cards.ref(item.id)}
      tabIndex={focusable ? 0 : -1}
      aria-labelledby={titleId}
      onFocus={onFocus}
      className="border-border bg-surface focus-visible:outline-focus flex flex-col gap-3 rounded-lg border p-4 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="flex flex-col gap-1">
        <p className="text-text-muted text-sm">
          {item.subjectType === 'opportunity' ? t('inbox.handoverFrom') : t('inbox.routedFrom')}
        </p>
        <h3 id={titleId} className="text-h3">
          {routedTitle(item)}
        </h3>
      </div>
      <RoutedFacts item={item} company={company} />
      <FailureMessage failure={complete.failure} />
      <div className="flex flex-wrap items-center gap-3">
        {item.accountId === null ? null : (
          <Link
            href={customerHref(item.accountId, item.entityId)}
            aria-keyshortcuts="O"
            className="text-accent-text underline-offset-4 hover:underline"
          >
            {t('inbox.openCustomer')}
          </Link>
        )}
        <Button
          size="sm"
          variant="secondary"
          aria-keyshortcuts="D"
          pending={complete.pending}
          onClick={() => {
            run('dismiss');
          }}
        >
          {t('inbox.routedComplete')}
        </Button>
      </div>
    </li>
  );
}
