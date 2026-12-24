import type { AgentRunTraceDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { subjectHref, subjectName } from '../../screens/agent-runs';
import { DateTime } from '../date-time';

// G6 a run's trace (docs/runs/phase6/g6-phase6-exit.md point 10, question 7 (a)): what the run was
// and each model call's prompt and answer, masked as the run stored them, as plain preformatted
// text, never as markup. Read-only: there is no way to unmask, copy out or export them here.

/**
 * What a run was for and why it ended as it did: the reason the checks gave, else what its ending
 * means, since nothing more is recorded. The texts themselves stay folded until someone needs them.
 */
export async function AgentRunTrace({
  trace,
  agent,
  company,
}: {
  trace: AgentRunTraceDto;
  /** The assistant's name. */
  agent: string;
  company: string;
}) {
  const t = await getTranslations('agents.trace');
  const reasons = await getTranslations('agents.filterReason');
  const { run, entityId } = trace;
  return (
    <>
      <p className="max-w-form text-body-lg">
        {run.filterReason === null
          ? t(`why.${run.outcome}`)
          : t('whyRefused', { reason: reasons(run.filterReason) })}
      </p>
      <div className="max-w-form">
        <Facts
          items={[
            {
              id: 'for',
              label: t('for'),
              value:
                run.subject === null ? (
                  <span className="text-text-muted">{t('noSubject')}</span>
                ) : (
                  <Link
                    className="text-accent-text underline-offset-4 hover:underline"
                    href={subjectHref(entityId, run.subject)}
                  >
                    {subjectName(run.subject)}
                  </Link>
                ),
            },
            { id: 'agent', label: t('agent'), value: agent },
            { id: 'company', label: t('company'), value: company },
            { id: 'when', label: t('when'), value: <DateTime value={run.createdAt} /> },
          ]}
        />
      </div>
      {trace.calls.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <Fold title={t('fullText')}>
          <div className="flex flex-col gap-4">
            <p className="text-text-muted">{t('masked')}</p>
            <ol aria-label={t('callsLabel')} className="flex flex-col gap-6">
              {trace.calls.map((call, at) => (
                <li key={at} className="flex flex-col gap-3">
                  <h2 className="text-h3">{t('call', { number: at + 1 })}</h2>
                  <Text heading={t('prompt')} words={call.prompt} />
                  <Text heading={t('answer')} words={call.answer} />
                </li>
              ))}
            </ol>
          </div>
        </Fold>
      )}
    </>
  );
}

function Text({ heading, words }: { heading: string; words: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-text-muted">{heading}</h3>
      {/* Focusable, so a long text scrolls from the keyboard too. */}
      <pre
        tabIndex={0}
        className="bg-surface-2 text-body-dense max-h-96 overflow-auto rounded-md p-3 break-words whitespace-pre-wrap"
      >
        {words}
      </pre>
    </div>
  );
}
