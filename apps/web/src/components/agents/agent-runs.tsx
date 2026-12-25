import type { AgentRunPageDto, AgentRunRowDto } from '@shakti/contracts';
import { CardList, StatusBadge } from '@shakti/ui';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { actionTypeName } from '../../screens/agents';
import { agentNameKey, runsHref, traceHref, type RunsQuery } from '../../screens/agent-runs';
import { DateTime } from '../date-time';

// G6 Admin › Agents › Runs (docs/runs/phase6/g6-phase6-exit.md point 10): one company's agent runs
// of the last 30 days, newest first, by agent and outcome, fifty at a time, each with a link to
// its trace when one is kept. Rendered on the server: the filters and pages are links.

async function words() {
  const [t, agents] = await Promise.all([
    getTranslations('agents.runs'),
    getTranslations('agents'),
  ]);
  return { t, agents };
}
type Words = Awaited<ReturnType<typeof words>>;

function agentName(w: Words, agent: string): string {
  return w.agents(`names.${agentNameKey(agent)}` as 'names.sizing');
}

function kindName(w: Words, actionType: string): string {
  const name = actionTypeName(actionType);
  return name === undefined ? w.agents('copilot.suggestion') : w.agents(`actionTypes.${name}`);
}

function outcomeOf(w: Words, run: AgentRunRowDto) {
  return (
    <span className="flex flex-col gap-0.5">
      <span>{w.agents(`outcome.${run.outcome}`)}</span>
      {run.filterReason === null ? null : (
        <span className="text-text-muted text-xs">
          {w.agents(`filterReason.${run.filterReason}`)}
        </span>
      )}
    </span>
  );
}

function traceOf(w: Words, entityId: number, run: AgentRunRowDto) {
  return run.traced ? (
    <Link href={traceHref(entityId, run.runId)}>{w.t('read')}</Link>
  ) : (
    <span className="text-text-muted">{w.t('noTrace')}</span>
  );
}

/** One group of filter links: every value (when `all` names it), then each one, the current one marked. */
function FilterLinks({
  label,
  current,
  values,
  name,
  href,
  all,
}: {
  label: string;
  current: string | undefined;
  values: readonly string[];
  name: (value: string) => string;
  href: (value: string | undefined) => string;
  all?: string;
}) {
  const options: (string | undefined)[] = all === undefined ? [...values] : [undefined, ...values];
  return (
    <nav aria-label={label} className="flex flex-col gap-1">
      <span className="text-text-muted text-sm">{label}</span>
      <ul className="flex flex-wrap gap-2">
        {options.map((value) => {
          const selected = value === current;
          return (
            <li key={value ?? 'all'}>
              <Link
                href={href(value)}
                aria-current={selected ? 'true' : undefined}
                className={
                  selected
                    ? 'border-accent bg-accent-soft text-accent-text inline-flex min-h-11 items-center rounded-full border px-3 text-sm'
                    : 'border-border hover:bg-surface-2 inline-flex min-h-11 items-center rounded-full border px-3 text-sm'
                }
              >
                {value === undefined ? all : name(value)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The list, its filters and its pages. */
export async function AgentRuns({
  page,
  query,
  entityId,
  companies,
  agents,
  outcomes,
}: {
  page: AgentRunPageDto;
  query: RunsQuery;
  entityId: number;
  /** The companies the viewer works for, one of which is shown at a time. */
  companies: readonly { id: number; name: string }[];
  agents: readonly string[];
  outcomes: readonly string[];
}) {
  const w = await words();
  const { t } = w;
  const filters = { agent: query.agent, outcome: query.outcome };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {companies.length > 1 ? (
          <FilterLinks
            label={t('companyFilter')}
            current={String(entityId)}
            values={companies.map((c) => String(c.id))}
            name={(id) => companies.find((c) => String(c.id) === id)?.name ?? id}
            href={(id) => runsHref(Number(id), filters)}
          />
        ) : null}
        <FilterLinks
          label={t('agentFilter')}
          current={query.agent}
          values={agents}
          name={(a) => agentName(w, a)}
          href={(agent) => runsHref(entityId, { ...filters, agent })}
          all={t('allAgents')}
        />
        <FilterLinks
          label={t('outcomeFilter')}
          current={query.outcome}
          values={outcomes}
          name={(o) => w.agents(`outcome.${o}` as 'outcome.failed')}
          href={(outcome) => runsHref(entityId, { ...filters, outcome })}
          all={t('allOutcomes')}
        />
      </div>
      {page.items.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <>
          <CardList
            label={t('caption')}
            items={page.items.map((run) => ({
              key: run.runId,
              title: <DateTime value={run.createdAt} />,
              fields: [
                { id: 'agent', label: t('columns.agent'), value: agentName(w, run.agent) },
                { id: 'kind', label: t('columns.kind'), value: kindName(w, run.actionType) },
                { id: 'outcome', label: t('columns.outcome'), value: outcomeOf(w, run) },
                { id: 'trace', label: t('columns.trace'), value: traceOf(w, entityId, run) },
              ],
            }))}
          />
          <div className="border-border bg-surface hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="text-text-muted">
                <tr className="border-border border-b">
                  {(['when', 'agent', 'kind', 'outcome', 'trace'] as const).map((c) => (
                    <th key={c} scope="col" className="px-4 py-2 font-medium">
                      {t(`columns.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.items.map((run) => (
                  <tr key={run.runId} className="border-border border-b last:border-b-0">
                    <td className="px-4 py-2 whitespace-nowrap">
                      <DateTime value={run.createdAt} />
                    </td>
                    <td className="px-4 py-2">{agentName(w, run.agent)}</td>
                    <td className="px-4 py-2">{kindName(w, run.actionType)}</td>
                    <td className="px-4 py-2">{outcomeOf(w, run)}</td>
                    <td className="px-4 py-2">{traceOf(w, entityId, run)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {query.cursor === undefined ? null : (
          <Link href={runsHref(entityId, filters)}>{t('newest')}</Link>
        )}
        {page.nextCursor === null ? null : (
          <Link href={runsHref(entityId, { ...filters, cursor: page.nextCursor })}>
            {t('older')}
          </Link>
        )}
      </div>
      <p className="text-text-muted text-sm">
        <StatusBadge tone="neutral">{t('readOnly')}</StatusBadge>
      </p>
    </div>
  );
}
