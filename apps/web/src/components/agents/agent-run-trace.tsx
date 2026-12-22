import type { AgentRunTraceDto } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import { actionTypeName } from '../../screens/agents';
import { agentNameKey } from '../../screens/agent-runs';
import { DateTime } from '../date-time';

// G6 a run's trace (docs/runs/phase6/g6-phase6-exit.md point 10, question 7 (a)): what the run was
// and each model call's prompt and answer, masked as the run stored them, as plain preformatted
// text, never as markup. Read-only: there is no way to unmask, copy out or export them here.

export async function AgentRunTrace({ trace }: { trace: AgentRunTraceDto }) {
  const [t, agents] = await Promise.all([
    getTranslations('agents.trace'),
    getTranslations('agents'),
  ]);
  const { run } = trace;
  const kind = actionTypeName(run.actionType);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="trace-run" className="flex flex-col gap-2">
        <h2 id="trace-run" className="text-h3">
          {t('runHeading')}
        </h2>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
          <dt className="text-text-muted">{t('when')}</dt>
          <dd>
            <DateTime value={run.createdAt} />
          </dd>
          <dt className="text-text-muted">{t('agent')}</dt>
          <dd>{agents(`names.${agentNameKey(run.agent)}` as 'names.sizing')}</dd>
          <dt className="text-text-muted">{t('kind')}</dt>
          <dd>
            {kind === undefined ? agents('copilot.suggestion') : agents(`actionTypes.${kind}`)}
          </dd>
          <dt className="text-text-muted">{t('outcome')}</dt>
          <dd className="flex flex-col gap-0.5">
            <span>{agents(`outcome.${run.outcome}`)}</span>
            {run.filterReason === null ? null : (
              <span className="text-text-muted">{agents(`filterReason.${run.filterReason}`)}</span>
            )}
          </dd>
        </dl>
        <p className="text-text-muted text-sm">{t('masked')}</p>
      </section>
      {trace.calls.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <ol aria-label={t('callsLabel')} className="flex flex-col gap-4">
          {trace.calls.map((call, at) => (
            <li
              key={at}
              className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
            >
              <h3 className="font-medium">{t('call', { number: at + 1 })}</h3>
              <div className="flex flex-col gap-1">
                <h4 className="text-text-muted text-sm">{t('prompt')}</h4>
                {/* Focusable, so a long text scrolls from the keyboard too. */}
                <pre
                  tabIndex={0}
                  className="bg-surface-2 max-h-96 overflow-auto rounded-md p-3 text-xs break-words whitespace-pre-wrap"
                >
                  {call.prompt}
                </pre>
              </div>
              <div className="flex flex-col gap-1">
                <h4 className="text-text-muted text-sm">{t('answer')}</h4>
                {/* Focusable, so a long text scrolls from the keyboard too. */}
                <pre
                  tabIndex={0}
                  className="bg-surface-2 max-h-96 overflow-auto rounded-md p-3 text-xs break-words whitespace-pre-wrap"
                >
                  {call.answer}
                </pre>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
