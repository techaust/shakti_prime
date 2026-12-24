'use client';

import type { LeadPageDto, SizingDto } from '@shakti/contracts';
import { Button, Skeleton } from '@shakti/ui';
import { BackIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { StepLine } from '@shakti/ui/step-line';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import type { MouseEvent } from 'react';
import type { CopilotState } from '../../screens/copilot/use-copilot';
import { sizingKindFor } from '../../screens/converting';
import { formatCount, formatDate } from '../../screens/format';
import { LEAD_PAGE_TABS, leadPageHref, type LeadPageTab } from '../../screens/lead-page';
import { CallArea } from '../calling/call-bar';
import type { LeadCall } from '../calling/use-lead-call';
import { useLoadedAhead } from '../calling/loaded-ahead';
import { LeadBand } from './lead-band';

const loadSizing = () => import('../sizing/sizing-panel').then((m) => m.SizingPanel);
const loadQuote = () => import('../converting/quote-panel').then((m) => m.QuotePanel);
const loadChats = () =>
  import('../../screens/messaging/whatsapp-chats').then((m) => m.WhatsAppChats);
const loadQualification = () => import('./qualification-card').then((m) => m.QualificationCard);
const loadOutcomes = () => import('../calling/outcomes').then((m) => m.Outcomes);
const loadCalls = () => import('./calls-so-far').then((m) => m.CallsSoFar);
const loadAside = () => import('./lead-aside').then((m) => m.LeadAside);
/** What a tab or a button may open next, which must be here should the signal go. */
const OPENS_LATER = [loadSizing, loadQuote, loadChats, loadQualification, loadOutcomes, loadCalls];

// Each part of a tab loads when its tab first opens, so the page's first load carries none. Each
// names what stands in its place meanwhile: without one the whole page gives way to its loading
// screen, and a call on the line goes out of sight.
const SizingPanel = dynamic(loadSizing, { loading: () => <Skeleton className="h-96 w-full" /> });
const QuotePanel = dynamic(loadQuote, { loading: () => <Skeleton className="h-96 w-full" /> });
const WhatsAppChats = dynamic(loadChats, { loading: () => <Skeleton className="h-40 w-full" /> });
const QualificationCard = dynamic(loadQualification, {
  loading: () => <Skeleton className="h-40 w-full" />,
});
const Outcomes = dynamic(loadOutcomes, { loading: () => <Skeleton className="h-52 w-full" /> });
const CallsSoFar = dynamic(loadCalls, { loading: () => <Skeleton className="h-20 w-full" /> });
const LeadAside = dynamic(loadAside, { loading: () => <Skeleton className="h-60 w-full" /> });

/**
 * One lead as the lead's own page and Converting show it (docs/runs/phase7/vs-leads.md, point 2).
 * Everything it shows and everything it offers comes from the one read (`loadLeadPage`, with its
 * `can`), so the two places cannot differ in what a person may do.
 */
export interface LeadBodyProps {
  lead: LeadPageDto;
  /** The open tab, which the page keeps in its address. */
  tab: LeadPageTab;
  onTab: (tab: LeadPageTab) => void;
  /**
   * Make a quote is open, under the band where the tabs were; opened by the page's button or key.
   */
  quoting: boolean;
  onQuoting: (open: boolean) => void;
  /**
   * The call of the page, which outlives a change of tab and of lead: it stays mounted above the
   * tabs, and only the Call button stands in the page's header.
   */
  call: LeadCall;
  copilot: CopilotState;
  /** Whether one press of a key works, which the tick beside the outcomes turns off. */
  keys: { on: boolean; setOn: (on: boolean) => void };
  /** Told of each change saved here (a size, a quote), so the page reads the lead again. */
  onChanged: (sizing?: SizingDto) => void;
}

/** The stages the lead goes through, each with the day it was reached. */
function Stages({ lead }: { lead: LeadPageDto }) {
  const t = useTranslations('leadPage.stages');
  const { stages } = lead;
  const at = stages.findIndex((stage) => stage.current);
  const next = stages.slice(at + 1).find((stage) => !stage.reached);
  const current = stages[at];
  return (
    <StepLine
      label={t('label')}
      allLabel={t('all')}
      progressText={t('progress', {
        n: Math.max(at, 0) + 1,
        total: stages.length,
        name: current?.name ?? lead.stageName,
      })}
      {...(next === undefined ? {} : { nextText: t('next', { name: next.name }) })}
      steps={stages.map((stage) => {
        const state =
          stage.current && stage.kind !== 'won' ? 'now' : stage.reached ? 'done' : 'next';
        return {
          id: stage.id,
          name: stage.name,
          state,
          stateText: t(`state.${state}`),
          ...(stage.reachedAt === null
            ? {}
            : {
                detail: (
                  <time dateTime={stage.reachedAt} className="tabular-nums">
                    {formatDate(new Date(stage.reachedAt))}
                  </time>
                ),
              }),
        };
      })}
    />
  );
}

export function LeadBody({
  lead,
  tab,
  onTab,
  quoting,
  onQuoting,
  call,
  copilot,
  keys,
  onChanged,
}: LeadBodyProps) {
  const t = useTranslations('leadPage');
  useLoadedAhead(OPENS_LATER);

  /** The tab opens here; a new window or a shared link opens the lead's own page at it. */
  function choose(event: MouseEvent, next: LeadPageTab) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onTab(next);
  }

  const counts: Record<LeadPageTab, number> = {
    size: 0,
    calls: lead.counts.calls,
    messages: lead.counts.chats,
  };

  return (
    <div className="@container flex min-w-0 flex-col gap-5">
      <Stages lead={lead} />
      <LeadBand lead={lead} />
      <CallArea call={call} />
      {quoting ? (
        <section aria-label={t('actions.quote')} className="flex min-w-0 flex-col gap-3">
          <Button
            variant="link"
            onClick={() => {
              onQuoting(false);
            }}
          >
            <BackIcon aria-hidden />
            {t('closeQuote')}
          </Button>
          <QuotePanel
            key={lead.opportunityId}
            entityId={lead.entityId}
            opportunityId={lead.opportunityId}
            onMade={() => {
              onChanged();
            }}
          />
        </section>
      ) : (
        <>
          <PageTabs label={t('tabsLabel')}>
            {LEAD_PAGE_TABS.map((name) => (
              <PageTab
                key={name}
                href={leadPageHref(lead.entityId, lead.opportunityId, name)}
                current={name === tab}
                {...(counts[name] === 0 ? {} : { count: formatCount(counts[name]) })}
                onClick={(event) => {
                  choose(event, name);
                }}
              >
                {t(`tab.${name}`)}
              </PageTab>
            ))}
          </PageTabs>
          {tab === 'calls' ? (
            <Outcomes
              call={call}
              outcomes={lead.dispositions}
              keys={keys}
              suggestedId={copilot.preselectId}
            />
          ) : null}
          <div className="grid min-w-0 grid-cols-1 items-start gap-x-9 gap-y-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
            {/* Each part reads its own data; it is built afresh for another lead and tab. */}
            <div key={`${lead.opportunityId}:${tab}`} className="flex min-w-0 flex-col gap-8">
              {tab === 'size' ? (
                <>
                  <SizingPanel
                    entityId={lead.entityId}
                    opportunityId={lead.opportunityId}
                    canWrite={lead.can.write}
                    initialKind={sizingKindFor(lead.segment)}
                    onSaved={onChanged}
                  />
                  <QualificationCard
                    entityId={lead.entityId}
                    opportunityId={lead.opportunityId}
                    canWrite={lead.can.write}
                  />
                </>
              ) : tab === 'calls' ? (
                <CallsSoFar lead={lead} />
              ) : lead.counts.chats === 0 ? (
                <p className="text-text-muted">{t('noChats')}</p>
              ) : (
                <WhatsAppChats entityId={lead.entityId} accountId={lead.accountId} />
              )}
            </div>
            <LeadAside
              lead={lead}
              copilot={copilot}
              leaving={call.logging.leaving}
              keys={keys.on && lead.can.log}
            />
          </div>
        </>
      )}
    </div>
  );
}
