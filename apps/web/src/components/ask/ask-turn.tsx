'use client';

import type { AskMessageDto, AskSourceKind, AskSourceLabelDto } from '@shakti/contracts';
import {
  CustomersIcon,
  ICON_SIZE,
  ItemIcon,
  KnowledgeIcon,
  LeadsIcon,
  OrdersIcon,
  PlaybookIcon,
  QuotesIcon,
} from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ComponentType } from 'react';
import {
  answerFigures,
  answerParts,
  citationNumbers,
  sourceHref,
  spokenAnswer,
  type AnswerPart,
  type SourceReader,
} from '../../screens/ask';

const ICONS: Readonly<
  Record<AskSourceKind, ComponentType<{ className?: string; 'aria-hidden'?: boolean }>>
> = {
  knowledge_file: KnowledgeIcon,
  playbook_directive: PlaybookIcon,
  pipeline_stage: LeadsIcon,
  opportunity: LeadsIcon,
  quote: QuotesIcon,
  sales_order: OrdersIcon,
  account: CustomersIcon,
  item: ItemIcon,
};

type Sources = ReadonlyMap<string, AskSourceLabelDto>;

/**
 * One question and its answer: the answer's words with its citations, the figures that have a name
 * and the records they come from, each a link to its page where this person opens one. The first
 * question of a conversation is the page's heading already, so it is not said again (`asHeading`).
 * An answer is text: a file or a record it quotes never becomes markup here.
 */
export function AskTurn({
  message,
  sources,
  reader,
  asHeading = false,
}: {
  message: AskMessageDto;
  sources: Sources;
  reader: SourceReader;
  asHeading?: boolean;
}) {
  const t = useTranslations('ask');
  const numbers = citationNumbers(message.answer);
  // A figure on a card says whose it is; one with no name stands in its sentence alone.
  const figures = answerFigures(message.answer).flatMap((figure) => {
    const label = figure.sourceId === undefined ? null : sources.get(figure.sourceId)?.label;
    return label === null || label === undefined ? [] : [{ value: figure.value, label }];
  });
  return (
    <article className="flex min-w-0 flex-col gap-5">
      {asHeading ? null : <Question text={message.question} />}
      <div className="max-w-form flex flex-col gap-3">
        {message.outcome === 'no_answer' ? (
          <p>{t('answer.noAnswer')}</p>
        ) : (
          answerParts(message.answer).map((paragraph, i) => (
            <p key={i} className="break-words">
              {paragraph.map((part, j) => (
                <Part key={j} part={part} numbers={numbers} sources={sources} reader={reader} />
              ))}
            </p>
          ))
        )}
        {message.unsourced > 0 ? (
          <p className="text-text-muted">{t('answer.unsourcedNote')}</p>
        ) : null}
      </div>
      {figures.length === 0 ? null : (
        <section aria-label={t('answer.figures')}>
          <ul className="flex flex-wrap gap-2">
            {figures.map((figure) => (
              <li
                key={figure.value}
                className="bg-surface-2 flex min-w-32 flex-col rounded-lg px-4 py-3"
              >
                <span className="text-text-muted text-caption">{figure.label}</span>
                <span className="text-h3 tabular-nums">{figure.value}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {numbers.size === 0 ? null : (
        <section aria-label={t('answer.sources')} className="flex flex-col gap-2">
          <h2 className="text-text-muted font-medium">{t('answer.sources')}</h2>
          <ol className="flex flex-wrap gap-2">
            {[...numbers].map(([id, number]) => (
              <li key={id} className="max-w-full min-w-0">
                <Source source={sources.get(id)} number={number} reader={reader} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}

/** That an answer has come and what it says, in one sentence for a screen reader. */
export function Arrived({ message }: { message: AskMessageDto }) {
  const t = useTranslations('ask');
  return t('arrived', {
    answer: message.outcome === 'no_answer' ? t('answer.noAnswer') : spokenAnswer(message.answer),
  });
}

/** A question of the person's own, beside the answers. */
export function Question({ text }: { text: string }) {
  const t = useTranslations('ask');
  return (
    <div className="bg-accent-soft ml-auto max-w-5/6 rounded-xl px-4 py-2.5">
      <p className="sr-only">{t('answer.you')}</p>
      <p className="break-words whitespace-pre-line">{text}</p>
    </div>
  );
}

function Source({
  source,
  number,
  reader,
}: {
  source: AskSourceLabelDto | undefined;
  number: number;
  reader: SourceReader;
}) {
  const t = useTranslations('ask');
  const look =
    'border-border inline-flex max-w-full min-w-0 items-center gap-2 rounded-lg border px-3 py-2';
  const count = (
    <span aria-hidden className="text-text-subtle text-caption tabular-nums">
      {number}
    </span>
  );
  if (source?.label == null) {
    return (
      <span className={look}>
        {count}
        <span className="text-text-muted">{t('answer.sourceGone')}</span>
      </span>
    );
  }
  const Icon = ICONS[source.kind];
  const words = (
    <>
      {count}
      <Icon aria-hidden className={`${ICON_SIZE.inline} text-text-muted shrink-0`} />
      <span className="min-w-0 break-words">
        <span className="text-text-muted">{t(`kind.${source.kind}`)}</span> {source.label}
      </span>
    </>
  );
  const href = sourceHref(source, reader);
  return href === undefined ? (
    <span className={look}>{words}</span>
  ) : (
    <Link
      href={href}
      className={`${look} bg-surface hover:bg-surface-2 max-md:min-h-control-phone transition-colors duration-(--motion-fast)`}
    >
      {words}
    </Link>
  );
}

/** One run of an answer: words, a numbered citation, or the sentence for a figure taken out. */
function Part({
  part,
  numbers,
  sources,
  reader,
}: {
  part: AnswerPart;
  numbers: ReadonlyMap<string, number>;
  sources: Sources;
  reader: SourceReader;
}) {
  const t = useTranslations('ask');
  if (part.kind === 'text') return <>{part.text}</>;
  if (part.kind === 'unsourced') return <em>{t('answer.unsourcedFigure')}</em>;
  const number = numbers.get(part.id) ?? 0;
  const source = sources.get(part.id);
  const href = source === undefined ? undefined : sourceHref(source, reader);
  const mark = (
    <>
      <span aria-hidden="true">{`[${String(number)}]`}</span>
      <span className="sr-only">{t('answer.sourceNumber', { number })}</span>
    </>
  );
  return (
    <sup className="ms-0.5">
      {href === undefined ? (
        mark
      ) : (
        <Link href={href} className="text-accent-text">
          {mark}
        </Link>
      )}
    </sup>
  );
}
