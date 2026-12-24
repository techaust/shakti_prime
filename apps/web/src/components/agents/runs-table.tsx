'use client';

import type { AgentRunPageDto, AgentRunRowDto, ListAgentRunsInput } from '@shakti/contracts';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { agentRuns } from '../../actions/agent-runs';
import { RUN_TONE, subjectName, traceHref } from '../../screens/agent-runs';
import { actionTypeName } from '../../screens/agents';
import { agentNameKey } from '../../screens/contract-values';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/** One company's runs, newest first, with what each was about and how it ended. */
export function RunsTable({
  initial,
  asked,
  named,
}: {
  initial: AgentRunPageDto;
  /** What the first page was asked for; the next ones go on from it. */
  asked: Pick<ListAgentRunsInput, 'entityId' | 'agent' | 'outcome'>;
  /** Names the assistant on each row: the list holds more than one's runs. */
  named: boolean;
}) {
  const t = useTranslations('agents.runs');
  const agents = useTranslations('agents');
  const [rows, setRows] = useState<readonly AgentRunRowDto[]>(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const more = useQuery<AgentRunPageDto>();
  const kind = (run: AgentRunRowDto) => {
    const key = actionTypeName(run.actionType);
    return key === undefined ? agents('copilot.suggestion') : agents(`actionTypes.${key}`);
  };
  if (rows.length === 0) return <p className="text-text-muted">{t('empty')}</p>;
  return (
    <>
      <PlainTable
        caption={t('caption')}
        rows={rows}
        rowKey={(r) => r.runId}
        columns={[
          {
            id: 'subject',
            header: t('columns.subject'),
            primary: true,
            cell: (r) => (
              <Link
                className="hover:text-accent-text font-semibold"
                href={traceHref(asked.entityId, r.runId)}
              >
                {r.subject === null ? t('noSubject') : subjectName(r.subject)}
              </Link>
            ),
          },
          ...(named
            ? [
                {
                  id: 'agent',
                  header: t('columns.agent'),
                  cell: (r: AgentRunRowDto) => agents(`names.${agentNameKey(r.agent)}`),
                },
              ]
            : []),
          { id: 'kind', header: t('columns.kind'), cell: kind },
          {
            id: 'outcome',
            header: t('columns.outcome'),
            cell: (r) => <Ending run={r} />,
          },
          {
            id: 'when',
            header: t('columns.when'),
            align: 'end',
            cell: (r) => <DateTime value={r.createdAt} />,
          },
        ]}
      />
      <FailureMessage failure={more.failure} />
      {cursor === null ? null : (
        <div className="self-center">
          <Button
            variant="secondary"
            pending={more.pending}
            onClick={() => {
              more.load(
                () => agentRuns({ ...asked, cursor }),
                (page) => {
                  setRows((all) => [...all, ...page.items]);
                  setCursor(page.nextCursor);
                },
              );
            }}
          >
            {t('showMore')}
          </Button>
        </div>
      )}
      <p className="text-text-muted">{t('kept')}</p>
    </>
  );
}

function Ending({ run }: { run: AgentRunRowDto }) {
  const agents = useTranslations('agents');
  const tone: StatusTone = RUN_TONE[run.outcome];
  return (
    <>
      <StatusBadge tone={tone}>{agents(`outcome.${run.outcome}`)}</StatusBadge>
      {run.filterReason === null ? null : (
        <span className="text-text-muted block">{agents(`filterReason.${run.filterReason}`)}</span>
      )}
    </>
  );
}
