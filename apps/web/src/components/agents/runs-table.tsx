import type { AgentRunRowDto } from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { RUN_TONE, subjectName, traceHref } from '../../screens/agent-runs';
import { actionTypeName } from '../../screens/agents';
import { agentNameKey } from '../../screens/contract-values';
import { DateTime } from '../date-time';

/** One company's runs, newest first, with what each was about and how it ended. */
export async function RunsTable({
  rows,
  entityId,
  named,
}: {
  rows: readonly AgentRunRowDto[];
  entityId: number;
  /** Names the assistant on each row: the list holds more than one's runs. */
  named: boolean;
}) {
  const t = await getTranslations('agents.runs');
  const agents = await getTranslations('agents');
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
                href={traceHref(entityId, r.runId)}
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
      <p className="text-text-muted">{t('kept')}</p>
    </>
  );
}

async function Ending({ run }: { run: AgentRunRowDto }) {
  const agents = await getTranslations('agents');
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
