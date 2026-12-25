'use client';

import type {
  ConciergeDraftState,
  ConciergeReportDto,
  CopilotReportDto,
  ShadowProposalDto,
  ShadowReportDto,
} from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { shadowReport } from '../../actions/agents';
import { conciergeReport } from '../../actions/concierge';
import { copilotReport } from '../../actions/copilot';
import type { ActionResult } from '../../actions/result';
import { customerHref } from '../../screens/customers';
import { formatCount } from '../../screens/format-count';
import { SHADOW_PAGE_SIZE, signedPoints } from '../../screens/shadow-report';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/** What the three reports with a list have in common. */
interface Listed<Row> {
  entityId: number;
  from: string;
  to: string;
  items: Row[];
  nextCursor: string | null;
}

/** Each suggestion beside what people did, newest first, a page at a time. */
function RecordList<Row, Report extends Listed<Row>>({
  initial,
  read,
  rowKey,
  columns,
  caption,
  empty,
}: {
  initial: Report;
  read: (input: object) => Promise<ActionResult<Report>>;
  rowKey: (row: Row) => string;
  columns: readonly PlainTableColumn<Row>[];
  caption: string;
  empty: string;
}) {
  const t = useTranslations('agents.shadow');
  const [rows, setRows] = useState<readonly Row[]>(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const more = useQuery<Report>();
  if (rows.length === 0) return <p className="text-text-muted">{empty}</p>;
  return (
    <>
      <PlainTable caption={caption} columns={columns} rows={rows} rowKey={rowKey} />
      <FailureMessage failure={more.failure} />
      {cursor === null ? null : (
        <div className="self-center print:hidden">
          <Button
            variant="secondary"
            pending={more.pending}
            onClick={() => {
              const { entityId, from, to } = initial;
              more.load(
                () => read({ entityId, from, to, cursor, limit: SHADOW_PAGE_SIZE }),
                (page) => {
                  setRows((all) => [...all, ...page.items]);
                  setCursor(page.nextCursor);
                },
              );
            }}
          >
            {t('loadMore')}
          </Button>
        </div>
      )}
    </>
  );
}

/** The customer, as a link where the viewer may read the name, over when it was suggested. */
function Customer({
  name,
  accountId,
  company,
  at,
}: {
  name: string | null;
  accountId: string | null;
  company: number;
  at: string;
}) {
  const t = useTranslations('agents.shadow');
  return (
    <>
      {name !== null && accountId !== null ? (
        <Link
          className="hover:text-accent-text font-semibold"
          href={customerHref(accountId, company)}
        >
          {name}
        </Link>
      ) : (
        <span className="text-text-muted">{t('unknownCustomer')}</span>
      )}
      <span className="text-text-muted block">
        <DateTime value={at} />
      </span>
    </>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="text-text-muted">{children}</span>
);

const AGREEMENT_TONE: Record<ShadowProposalDto['agreement'], StatusTone> = {
  agree: 'success',
  disagree: 'warning',
  pending: 'neutral',
};

/** Lead sorting's proposals beside what people did with the lead. */
export function ShadowList({ initial }: { initial: ShadowReportDto }) {
  const t = useTranslations('agents.shadow');
  const pipelineName = (name: string | null) => name ?? t('otherPipeline');

  function proposed(r: ShadowProposalDto) {
    switch (r.kind) {
      case 'pipeline':
        return pipelineName(r.proposedPipelineName);
      case 'score':
        return t('proposed.score', {
          change: signedPoints(r.proposedScoreChange ?? 0),
          score: String(r.proposedScore ?? ''),
        });
      case 'duplicate':
        return t('proposed.duplicate');
      case 'assignee':
        return r.proposedOwnerName ?? t('someone');
    }
  }

  function happened(r: ShadowProposalDto) {
    if (r.leadState === null) return t('happened.hidden');
    const score = String(r.score ?? '');
    switch (r.kind) {
      case 'pipeline':
        return t('happened.pipeline', { pipeline: pipelineName(r.pipelineName) });
      case 'score':
        if (r.leadState === 'won') return t('happened.won', { score });
        if (r.leadState === 'lost') return t('happened.lost', { score });
        if (r.leadState === 'nurture') return t('happened.nurture', { score });
        return r.reachedQualified === true
          ? t('happened.qualified', { score })
          : t('happened.stillOpen', { score });
      case 'duplicate':
        return r.duplicateState === 'merged'
          ? t('happened.merged')
          : r.duplicateState === 'dismissed'
            ? t('happened.dismissed')
            : t('happened.openCard');
      case 'assignee':
        return r.ownerId === null
          ? t('happened.noOwner')
          : t('happened.owner', { person: r.ownerName ?? t('someone') });
    }
  }

  return (
    <RecordList<ShadowProposalDto, ShadowReportDto>
      initial={initial}
      read={shadowReport}
      rowKey={(r) => r.actionId}
      caption={t('caption')}
      empty={t('empty')}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (r) => (
            <Customer
              name={r.customerName}
              accountId={r.accountId}
              company={initial.entityId}
              at={r.createdAt}
            />
          ),
        },
        {
          id: 'proposed',
          header: t('columns.proposed'),
          cell: (r) => (
            <>
              <Quiet>{t(`kinds.${r.kind}`)}</Quiet>
              <span className="block">{proposed(r)}</span>
              {r.note === null ? null : (
                <span className="text-text-muted block">{t('note', { note: r.note })}</span>
              )}
            </>
          ),
        },
        { id: 'happened', header: t('columns.happened'), cell: happened },
        {
          id: 'agreement',
          header: t('columns.agreement'),
          cell: (r) => (
            <StatusBadge tone={AGREEMENT_TONE[r.agreement]}>
              {t(`agreement.${r.agreement}`)}
            </StatusBadge>
          ),
        },
      ]}
    />
  );
}

const DRAFT_TONE: Record<ConciergeDraftState, StatusTone> = {
  shadowed: 'neutral',
  waiting: 'accent',
  sent: 'success',
  edited: 'success',
  discarded: 'warning',
};

/** WhatsApp replies' drafts beside the customer's words and what the team sent. */
export function ConciergeList({ initial }: { initial: ConciergeReportDto }) {
  const t = useTranslations('agents.conciergeReport');
  return (
    <RecordList<ConciergeReportDto['items'][number], ConciergeReportDto>
      initial={initial}
      read={conciergeReport}
      rowKey={(r) => r.actionId}
      caption={t('caption')}
      empty={t('empty')}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (r) => (
            <Customer
              name={r.customerName}
              accountId={r.accountId}
              company={initial.entityId}
              at={r.createdAt}
            />
          ),
        },
        {
          id: 'asked',
          header: t('columns.asked'),
          cell: (r) =>
            r.asked === null ? (
              <Quiet>{t('file')}</Quiet>
            ) : (
              <span className="whitespace-pre-wrap">{r.asked}</span>
            ),
        },
        {
          id: 'draft',
          header: t('columns.draft'),
          cell: (r) => <span className="whitespace-pre-wrap">{r.draft}</span>,
        },
        {
          id: 'sent',
          header: t('columns.sent'),
          cell: (r) =>
            r.sent === null ? (
              <Quiet>{t('nothingSent')}</Quiet>
            ) : (
              <>
                <span className="whitespace-pre-wrap">
                  {r.sent.body ?? t('template', { name: r.sent.templateLabel ?? '' })}
                </span>
                {r.sent.fromDraft ? (
                  <span className="text-text-muted block">{t('fromDraft')}</span>
                ) : null}
              </>
            ),
        },
        {
          id: 'state',
          header: t('columns.state'),
          cell: (r) => (
            <StatusBadge tone={DRAFT_TONE[r.state]}>{t(`state.${r.state}`)}</StatusBadge>
          ),
        },
      ]}
    />
  );
}

const OUTCOME_TONE: Record<CopilotReportDto['items'][number]['outcomeAgreement'], StatusTone> = {
  agree: 'success',
  disagree: 'warning',
  pending: 'neutral',
  none: 'neutral',
};

/** Call notes' summaries beside the result the caller saved. */
export function CopilotList({ initial }: { initial: CopilotReportDto }) {
  const t = useTranslations('agents.copilotReport');
  const facts = useTranslations('qualification.facts');
  return (
    <RecordList<CopilotReportDto['items'][number], CopilotReportDto>
      initial={initial}
      read={copilotReport}
      rowKey={(r) => r.noteId}
      caption={t('caption')}
      empty={t('empty')}
      columns={[
        {
          id: 'customer',
          header: t('columns.customer'),
          primary: true,
          cell: (r) => (
            <Customer
              name={r.customerName}
              accountId={r.accountId}
              company={initial.entityId}
              at={r.createdAt}
            />
          ),
        },
        {
          id: 'suggested',
          header: t('columns.suggested'),
          cell: (r) => r.suggestedOutcome ?? <Quiet>{t('noSuggestion')}</Quiet>,
        },
        {
          id: 'logged',
          header: t('columns.logged'),
          cell: (r) => r.loggedOutcome ?? <Quiet>{t('notLogged')}</Quiet>,
        },
        {
          id: 'facts',
          header: t('columns.facts'),
          cell: (r) =>
            r.facts.length === 0 ? (
              <Quiet>{t('noFacts')}</Quiet>
            ) : (
              <span className="flex flex-col">
                {r.facts.map((f) => (
                  <span key={f.fact}>
                    {f.recorded === null
                      ? t('fact', { fact: facts(f.fact), heard: formatCount(f.heard) })
                      : t('factRecorded', {
                          fact: facts(f.fact),
                          heard: formatCount(f.heard),
                          recorded: formatCount(f.recorded),
                        })}
                  </span>
                ))}
              </span>
            ),
        },
        {
          id: 'agreement',
          header: t('columns.agreement'),
          cell: (r) => (
            <StatusBadge tone={OUTCOME_TONE[r.outcomeAgreement]}>
              {t(`agreement.${r.outcomeAgreement}`)}
            </StatusBadge>
          ),
        },
      ]}
    />
  );
}
