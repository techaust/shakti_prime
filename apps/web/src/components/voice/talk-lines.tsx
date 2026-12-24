'use client';

import type { AskSourceLabelDto } from '@shakti/contracts';
import { cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { sourceHref, type SourceReader } from '../../screens/ask';
import { linesToShow, type TalkLine } from '../../screens/talk';

/**
 * What was said, each line under its speaker's name and on their side, with the records an answer
 * came from below it. The words are text: a caption never becomes markup.
 */
export function TalkLines({ lines, reader }: { lines: readonly TalkLine[]; reader: SourceReader }) {
  const t = useTranslations('voice.live');
  return (
    <ol aria-live="polite" className="flex min-w-0 flex-col gap-4">
      {linesToShow(lines).map((line) => {
        const mine = line.speaker === 'person';
        return (
          <li
            key={line.id}
            className={cn(
              'flex max-w-[85%] min-w-0 flex-col gap-1',
              mine ? 'items-end self-end' : 'items-start self-start',
            )}
          >
            <span className="text-text-muted text-caption font-medium">
              {t(mine ? 'you' : 'shakti')}
            </span>
            <p
              className={cn(
                'max-w-full rounded-xl px-4 py-2.5 break-words whitespace-pre-line',
                mine ? 'bg-accent-soft' : 'bg-surface-2',
              )}
            >
              {line.text}
            </p>
            {line.shows.length === 0 ? null : (
              <TalkSources sources={line.shows} reader={reader} label={t('cards')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The records an answer came from, each a link to its page where this person opens one. They open
 * in a tab of their own: a talk ends when its page is left, and its lines go with it.
 */
export function TalkSources({
  sources,
  reader,
  label,
}: {
  sources: readonly AskSourceLabelDto[];
  reader: SourceReader;
  label: string;
}) {
  const t = useTranslations('voice');
  const ask = useTranslations('ask');
  return (
    <ul aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1">
      {sources.map((source) => {
        const href = sourceHref(source, reader);
        const words =
          source.label === null ? (
            ask('answer.sourceGone')
          ) : (
            <>
              <span className="text-text-muted">{ask(`kind.${source.kind}`)}</span> {source.label}
            </>
          );
        return (
          <li key={source.id} className="min-w-0 break-words">
            {href === undefined ? (
              <span className="text-text-muted">{words}</span>
            ) : (
              <Link
                href={href}
                target="_blank"
                className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline"
              >
                <span className="min-w-0">
                  {words}
                  <span className="sr-only">{t('newTab')}</span>
                </span>
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
