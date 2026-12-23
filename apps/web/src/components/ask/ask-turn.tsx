'use client';

import type { AskMessageDto, AskSourceLabelDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import {
  answerFigures,
  answerParts,
  citationNumbers,
  sourceHref,
  type AnswerPart,
} from '../../screens/ask';

/** One question and its answer: the answer's text with its citations, its figures and sources. */
export function AskTurn({
  message,
  sources,
}: {
  message: AskMessageDto;
  sources: ReadonlyMap<string, AskSourceLabelDto>;
}) {
  const t = useTranslations('ask');
  const numbers = citationNumbers(message.answer);
  const figures = answerFigures(message.answer);
  const cited = [...numbers.keys()];
  return (
    <article className="flex flex-col gap-3">
      <div className="bg-surface-muted self-end rounded-md px-4 py-2">
        <p className="sr-only">{t('answer.you')}</p>
        <p className="break-words whitespace-pre-line">{message.question}</p>
      </div>
      <div className="border-border bg-surface flex flex-col gap-3 rounded-md border p-4">
        {message.outcome === 'no_answer' ? (
          <p>{t('answer.noAnswer')}</p>
        ) : (
          answerParts(message.answer).map((paragraph, i) => (
            <p key={i} className="break-words">
              {paragraph.map((part, j) => (
                <Part key={j} part={part} numbers={numbers} sources={sources} />
              ))}
            </p>
          ))
        )}
        {message.unsourced > 0 ? (
          <p className="text-text-muted text-sm">{t('answer.unsourcedNote')}</p>
        ) : null}
        {figures.length === 0 ? null : (
          <section aria-label={t('answer.figures')}>
            <ul className="flex flex-wrap gap-2">
              {figures.map((f) => {
                const source = f.sourceId === undefined ? undefined : sources.get(f.sourceId);
                return (
                  <li
                    key={f.value}
                    className="border-border bg-surface-muted flex min-w-32 flex-col rounded-md border px-3 py-2"
                  >
                    <span className="text-lg font-semibold tabular-nums">{f.value}</span>
                    {source?.label === undefined || source.label === null ? null : (
                      <span className="text-text-muted text-xs">{source.label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {cited.length === 0 ? null : (
          <section aria-label={t('answer.sources')} className="flex flex-col gap-2">
            <h3 className="text-text-muted text-sm font-medium">{t('answer.sources')}</h3>
            <ol className="flex flex-col gap-1">
              {cited.map((id) => {
                const source = sources.get(id);
                const href = source === undefined ? undefined : sourceHref(source);
                const words = source?.label ?? t('answer.sourceGone');
                return (
                  <li key={id} className="flex flex-wrap items-baseline gap-2 text-sm">
                    <span className="text-text-muted tabular-nums">{`${String(numbers.get(id))}.`}</span>
                    {source === undefined ? null : (
                      <span className="text-text-muted">{t(`kind.${source.kind}`)}</span>
                    )}
                    {href === undefined ? (
                      <span>{words}</span>
                    ) : (
                      <a
                        href={href}
                        className="text-accent-text underline-offset-2 hover:underline"
                      >
                        {words}
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>
    </article>
  );
}

/** One run of an answer: words, a numbered citation, or the sentence for a figure taken out. */
function Part({
  part,
  numbers,
  sources,
}: {
  part: AnswerPart;
  numbers: ReadonlyMap<string, number>;
  sources: ReadonlyMap<string, AskSourceLabelDto>;
}) {
  const t = useTranslations('ask');
  if (part.kind === 'text') return <>{part.text}</>;
  if (part.kind === 'unsourced') return <em>{t('answer.unsourcedFigure')}</em>;
  const number = numbers.get(part.id) ?? 0;
  const source = sources.get(part.id);
  const href = source === undefined ? undefined : sourceHref(source);
  const label = t('answer.sourceNumber', { number });
  const mark = (
    <>
      <span aria-hidden="true">{`[${String(number)}]`}</span>
      <span className="sr-only">{label}</span>
    </>
  );
  return (
    <sup className="ms-0.5">
      {href === undefined ? (
        mark
      ) : (
        <a href={href} className="text-accent-text">
          {mark}
        </a>
      )}
    </sup>
  );
}
