'use client';

import type { ConvertingBoardDto, ConvertingLeadDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { groupByRule, groupByStage, leadKey, tabOfAction } from '../../screens/converting';
import type { LeadPageTab } from '../../screens/lead-page';
import { ShortTime } from '../calling/near-time';
import { QueueGroup, QueueRow } from '../calling/queue-rows';
import { useSizeWords } from '../leads/size-words';

/** Where a lead stands, in the line under its name. */
function useLeadLine(): (lead: ConvertingLeadDto) => string {
  const t = useTranslations('converting.board');
  const states = useTranslations('quotes.state');
  const sizeWords = useSizeWords();
  return (lead) => {
    const size = sizeWords(lead.size);
    const quote = lead.quote;
    return [
      lead.village,
      size ?? lead.pipelineName,
      lead.heldOrder !== null
        ? t('orderHeld')
        : quote === null
          ? undefined
          : t('quoteIs', { number: quote.quoteNo, state: states(quote.state) }),
    ]
      .filter((part) => part !== undefined && part !== null)
      .join(', ');
  };
}

/**
 * The rows of Converting's list: what the rules say to do next, each lead under its reason, or all
 * of the converter's leads by stage.
 */
export function ConvertingList({
  board,
  view,
  openKey,
  companyOf,
  holdButton,
  onOpen,
}: {
  board: ConvertingBoardDto;
  view: 'todo' | 'all';
  /** The row of the open lead and its open part. */
  openKey: string | undefined;
  /** The company of a row, while the list holds leads of several. */
  companyOf: (of: { entityId: number }) => string | undefined;
  /** Keeps a row's button for J and K. */
  holdButton: (key: string) => (button: HTMLButtonElement | null) => void;
  onOpen: (lead: { entityId: number; opportunityId: string }, tab?: LeadPageTab) => void;
}) {
  const t = useTranslations('converting');
  const lineOf = useLeadLine();
  const facts = new Map(board.leads.map((one) => [one.opportunityId, one]));
  const asOf = Date.parse(board.asOf);
  return (
    <>
      {board.actions.length === 0 && board.leads.length > 0 ? (
        <p className="text-text-muted">
          {t(view === 'todo' ? 'next.empty' : 'next.emptyAll')}
        </p>
      ) : null}
      {board.leads.length === 0 ? (
        <p className="text-text-muted">{t('board.empty')}</p>
      ) : view === 'todo' ? (
        groupByRule(board.actions).map((group) => (
          <QueueGroup key={group.rule} title={t(`next.rule.${group.rule}`)}>
            {group.actions.map((action) => {
              const key = `${action.rule}:${leadKey(action)}`;
              const about = facts.get(action.opportunityId);
              return (
                <QueueRow
                  key={key}
                  id={key}
                  name={action.customerName}
                  line={about === undefined ? '' : lineOf(about)}
                  company={companyOf(action)}
                  {...(action.at === null ? {} : { time: <ShortTime value={action.at} /> })}
                  late={action.rule === 'callback_due'}
                  chosen={key === openKey}
                  buttonRef={holdButton(key)}
                  onOpen={() => {
                    onOpen(action, tabOfAction(action));
                  }}
                />
              );
            })}
          </QueueGroup>
        ))
      ) : (
        groupByStage(board.leads).map((group) => (
          <QueueGroup
            key={group.key}
            title={t('board.stage', { name: group.name, count: group.leads.length })}
          >
            {group.leads.map((one) => {
              const key = leadKey(one);
              const due = one.nextCall?.dueAt;
              return (
                <QueueRow
                  key={key}
                  id={key}
                  name={one.customerName}
                  line={lineOf(one)}
                  company={companyOf(one)}
                  {...(due === undefined ? {} : { time: <ShortTime value={due} /> })}
                  late={due !== undefined && Date.parse(due) <= asOf}
                  chosen={key === openKey}
                  buttonRef={holdButton(key)}
                  onOpen={() => {
                    onOpen(one);
                  }}
                />
              );
            })}
          </QueueGroup>
        ))
      )}
      {board.truncated ? (
        <p className="text-text-muted text-body-dense">{t('board.truncated')}</p>
      ) : null}
    </>
  );
}
