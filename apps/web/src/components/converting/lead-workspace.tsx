'use client';

import type { CallLeadDto, ConvertingLeadDto, ConvertingPanel, SizingDto } from '@shakti/contracts';
import { Button, EmptyState, Skeleton, StatusBadge } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { ViewedCompanies } from '../../screens/calling';
import { customerHref } from '../../screens/customers';
import { formatCount, formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { QUOTE_STATE_TONE } from '../../screens/quotes';
import { nextTab } from '../../screens/sizing';
import { panelsFor, sizingKindFor } from '../../screens/converting';
import { CallBar } from '../calling/call-bar';
import { CallPlan, useCallAllowed } from '../calling/call-plan';
import { DialNumber, LeadCompany, Outcomes, Panel } from '../calling/calling-parts';
import { nameOver, namesOf, WhoAsked } from '../calling/who-asked';
import type { useCallLogging } from '../calling/use-call-logging';
import { TimelineRow } from '../customers/timeline-row';
import { DateTime, momentValues } from '../date-time';
import { CopilotPanel, useCopilot } from '../../screens/copilot/copilot-panel';
import { FailureMessage } from '../screens/failure';

// The sizing form and the quote form load when their panel first opens, so the screen's first
// load carries neither. Each part loaded later names what stands in its place meanwhile: without
// one the whole page gives way to its loading screen, and a call on the line goes out of sight.
const SizingPanel = dynamic(() => import('../sizing/sizing-panel').then((m) => m.SizingPanel), {
  loading: () => <Skeleton className="h-96 w-full" />,
});
const QuotePanel = dynamic(() => import('./quote-panel').then((m) => m.QuotePanel), {
  loading: () => <Skeleton className="h-96 w-full" />,
});
// The customer's WhatsApp chat beside the lead (docs/03-roadmap-appendix/phase2.md §6.1).
const WhatsAppChats = dynamic(
  () => import('../../screens/messaging/whatsapp-chats').then((m) => m.WhatsAppChats),
  { loading: () => <Skeleton className="h-40 w-full" /> },
);
// The lead's qualification details, shown with the sizing they feed.
const QualificationCard = dynamic(
  () => import('../leads/qualification-card').then((m) => m.QualificationCard),
  { loading: () => <Skeleton className="h-40 w-full" /> },
);

// The dialog for an outcome's detail loads when an outcome first needs it, as in the calling
// workspace.
const OutcomeDialog = dynamic(
  () => import('../calling/outcome-dialog').then((m) => m.OutcomeDialog),
  { loading: () => null },
);

/** What the summary says of the lead's sizing. */
function SizingSummary({ lead }: { lead: ConvertingLeadDto }) {
  const t = useTranslations('converting');
  const size = useTranslations('converting.size');
  if (lead.sizing === 'stale') return <>{t('lead.sizingStale')}</>;
  if (lead.size === null) return <>{t('lead.sizingNone')}</>;
  return lead.size.kind === 'pump' && lead.size.hp !== null ? (
    <>{size('hp', { hp: formatCount(lead.size.hp) })}</>
  ) : lead.size.kwp !== null ? (
    <>{size('kwp', { kwp: formatCount(lead.size.kwp) })}</>
  ) : (
    <>{t('lead.sizingNone')}</>
  );
}

/** The lead on one screen: its stage, next call, sizing, quote and any held order. */
function Summary({ lead, facts }: { lead: CallLeadDto; facts: ConvertingLeadDto | undefined }) {
  const t = useTranslations('converting');
  const calling = useTranslations('calling');
  const quotes = useTranslations('quotes.state');
  const row = 'flex min-w-0 flex-col gap-0.5';
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={row}>
        <dt className="text-text-muted text-sm">{t('lead.stage')}</dt>
        <dd className="break-words">
          {calling('lead.stage', { pipeline: lead.pipelineName, stage: lead.stageName })}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-text-muted text-sm">{t('lead.nextCall')}</dt>
        <dd>
          {lead.nextCall === null ? t('lead.noNextCall') : <DateTime value={lead.nextCall.dueAt} />}
        </dd>
      </div>
      <div className={row}>
        <dt className="text-text-muted text-sm">{t('lead.sizing')}</dt>
        <dd>{facts === undefined ? '' : <SizingSummary lead={facts} />}</dd>
      </div>
      <div className={row}>
        <dt className="text-text-muted text-sm">{t('lead.quote')}</dt>
        <dd className="flex flex-wrap items-center gap-2 break-words">
          {facts?.quote === undefined || facts.quote === null ? (
            t('lead.noQuote')
          ) : (
            <>
              <span>
                {t.rich('lead.quoteLine', {
                  number: facts.quote.quoteNo,
                  state: quotes(facts.quote.state),
                  ...momentValues(facts.quote.validUntil),
                })}
              </span>
              <StatusBadge tone={QUOTE_STATE_TONE[facts.quote.state]}>
                {formatRupees(facts.quote.grandTotal)}
              </StatusBadge>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

/**
 * The calls panel: the number to dial, the outcomes and the lead's recent activity. The call bar
 * is not in it: the panel is built afresh for each lead and tab, and a call must outlive both.
 */
function CallsPanel({
  lead,
  calling,
  onPlan,
  onNamed,
}: {
  lead: CallLeadDto;
  calling: ReturnType<typeof useCallLogging>;
  /** Told whether the rules allow the call, for the call bar above the tabs. */
  onPlan: (lead: string, allowed: boolean) => void;
  /** Told when who asked was said, or their number added. */
  onNamed: () => void;
}) {
  const t = useTranslations('calling');
  const { dial, saving, picked } = calling;
  const copilot = useCopilot(lead);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DialNumber
        lead={lead}
        shown={calling.shown}
        failure={dial.failure}
        pending={dial.pending}
        leaving={calling.leaving}
        onShow={calling.showNumber}
        onSet={onNamed}
      />
      <CallPlan entityId={lead.entityId} opportunityId={lead.opportunityId} onPlan={onPlan} />
      <Outcomes
        lead={lead}
        pending={saving || calling.leaving}
        onPick={calling.pick}
        suggestedId={copilot.preselectId}
      />
      <FailureMessage failure={picked === undefined ? calling.failure : undefined} />
      <CopilotPanel copilot={copilot} leaving={calling.leaving} />
      <Panel id="converting-activity" title={t('activity.title')}>
        {lead.recentActivity.length === 0 ? (
          <p className="text-text-muted">{t('activity.empty')}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {lead.recentActivity.map((item) => (
              <TimelineRow key={item.id} item={item} />
            ))}
          </ol>
        )}
      </Panel>
      {picked === undefined ? null : (
        <OutcomeDialog
          outcome={picked.outcome}
          need={picked.need}
          pending={saving}
          failure={calling.failure}
          onSave={(detail) => {
            calling.saveCall(picked.outcome, detail);
          }}
          onCancel={() => {
            calling.setPicked(undefined);
          }}
        />
      )}
    </div>
  );
}

/** The order panel: the order the credit check holds, with a link to its page. */
function OrderPanel({ facts }: { facts: ConvertingLeadDto | undefined }) {
  const t = useTranslations('converting.order');
  const order = facts?.heldOrder;
  if (facts === undefined || order === null || order === undefined) return null;
  return (
    <div className="flex flex-col items-start gap-3">
      <p>
        {t('held', { number: order.soNo, amount: formatRupees(order.grandTotal) })}{' '}
        {t.rich('heldSince', momentValues(order.heldAt))}
      </p>
      <Button asChild variant="secondary">
        <Link href={orderHref(facts.entityId, order.id)}>{t('open')}</Link>
      </Button>
    </div>
  );
}

/**
 * The open lead: its name, where it stands and the call placed from the screen, then the parts the
 * converter works in (calls, sizing, quote and a held order) as tabs that move with the arrow keys.
 * The sizing panel and the quote builder are the ones the lead's other screens use.
 */
export function LeadWorkspace({
  lead,
  facts,
  panel,
  onPanel,
  canWrite,
  companies,
  calling,
  headingRef,
  panelRef,
  pending,
  onChanged,
}: {
  lead: CallLeadDto;
  facts: ConvertingLeadDto | undefined;
  panel: ConvertingPanel;
  onPanel: (panel: ConvertingPanel) => void;
  /** The caller may write the lead (`crm.lead.write`); the commands decide again on save. */
  canWrite: boolean;
  companies: ViewedCompanies;
  calling: ReturnType<typeof useCallLogging>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  pending: boolean;
  /** Told of each change (a call, a sizing, a quote), so the board reads again. */
  onChanged: (sizing?: SizingDto) => void;
}) {
  const t = useTranslations('converting');
  const calls = useTranslations('calling');
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panels = panelsFor(facts);
  const active = panels.includes(panel) ? panel : 'calls';
  // The bar is above the tabs and the call's plan in the calls tab, so what the plan said is here.
  const { allowed, onPlan } = useCallAllowed(lead.opportunityId);

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTab(panels.indexOf(active), e.key, panels.length);
    const target = next === undefined ? undefined : panels[next];
    if (next === undefined || target === undefined) return;
    e.preventDefault();
    onPanel(target);
    tabs.current[next]?.focus();
  }

  const body: Record<ConvertingPanel, ReactNode> = {
    calls: (
      <CallsPanel
        lead={lead}
        calling={calling}
        onPlan={onPlan}
        onNamed={() => {
          onChanged();
        }}
      />
    ),
    sizing: (
      <div className="flex flex-col gap-6">
        <QualificationCard
          entityId={lead.entityId}
          opportunityId={lead.opportunityId}
          canWrite={canWrite}
        />
        <SizingPanel
          entityId={lead.entityId}
          opportunityId={lead.opportunityId}
          canWrite={canWrite}
          initialKind={sizingKindFor(lead.segment)}
          onSaved={(saved) => {
            onChanged(saved);
          }}
        />
      </div>
    ),
    quote: (
      <QuotePanel
        entityId={lead.entityId}
        opportunityId={lead.opportunityId}
        onMade={() => {
          onChanged();
        }}
      />
    ),
    order: <OrderPanel facts={facts} />,
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section
        aria-labelledby="converting-lead"
        aria-busy={pending}
        className="border-border bg-surface flex min-w-0 flex-col gap-4 rounded-lg border p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              id="converting-lead"
              ref={headingRef}
              tabIndex={-1}
              className="text-h2 truncate outline-none"
            >
              {nameOver(namesOf(lead))}
            </h2>
            <WhoAsked
              lead={lead}
              onSet={() => {
                onChanged();
              }}
            />
            <LeadCompany companies={companies} entityId={lead.entityId} />
            <p className="text-text-muted text-sm">
              {[lead.village, lead.district].filter((v) => v !== null).join(', ')}
              {lead.village === null && lead.district === null ? '' : ' · '}
              {calls('score', { score: lead.score })}
            </p>
          </div>
          <Button size="sm" variant="link" asChild>
            <Link href={customerHref(lead.accountId, lead.entityId)}>{t('lead.openCustomer')}</Link>
          </Button>
        </div>
        <Summary lead={lead} facts={facts} />
        {/* With the lead, not in a tab, as on the Cold Caller workspace: it stays mounted through a
            change of tab and of lead, and shows a call only on the lead it was placed on. */}
        <CallBar
          lead={lead}
          allowed={allowed}
          saved={calling.saved}
          leaving={calling.leaving}
          onCall={calling.onDialled}
        />
      </section>
      <WhatsAppChats key={lead.accountId} entityId={lead.entityId} accountId={lead.accountId} />

      <div
        role="tablist"
        aria-label={t('lead.parts')}
        className="border-border flex flex-wrap gap-1 border-b"
      >
        {panels.map((name, index) => (
          <button
            key={name}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${name}`}
            aria-selected={active === name}
            aria-controls={`${id}-panel`}
            tabIndex={active === name ? 0 : -1}
            onClick={() => {
              onPanel(name);
            }}
            onKeyDown={onTabKey}
            className={
              active === name
                ? 'border-accent text-text -mb-px h-control border-b-2 px-3 font-medium'
                : 'text-text-muted hover:text-text -mb-px h-control border-b-2 border-transparent px-3'
            }
          >
            {t(`panel.${name}`)}
          </button>
        ))}
      </div>
      <div
        ref={panelRef}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${active}`}
        className="flex min-w-0 flex-col gap-4"
      >
        {/* The sizing panel and the quote form load their own data; each is rebuilt for another lead. */}
        <div key={`${lead.opportunityId}:${active}`}>{body[active]}</div>
      </div>
    </div>
  );
}

/** What the workspace shows before a lead is chosen. */
export function NoLead() {
  const t = useTranslations('converting.lead');
  return <EmptyState message={t('empty')} />;
}
