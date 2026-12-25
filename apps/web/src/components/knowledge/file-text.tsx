'use client';

import type { KnowledgeFileTextDto } from '@shakti/contracts';
import { Button, cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { getKnowledgeFileText } from '../../actions/knowledge';
import { partId } from '../../screens/knowledge';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { PARTS_PER_READ } from './parts';

// Both only for a file that was opened at a place: the words marked, and a place that is gone.
const Marked = dynamic(() => import('./marked').then((m) => m.Marked));
const NoticeBand = dynamic(() => import('@shakti/ui/notice-band').then((m) => m.NoticeBand));

/**
 * The text of a file as it was read, in order, as plain text: twenty parts at a time, before and
 * after what is shown. Each part says which of how many it is, never a page, which nobody kept.
 * Opened at a part, the page goes there, says so, and marks the words it was found by.
 */
export function FileText({
  initial,
  opened,
  find,
}: {
  initial: KnowledgeFileTextDto;
  /** The part the address names, counted from 1. */
  opened: number | undefined;
  find: string;
}) {
  const t = useTranslations('knowledge.file');
  const [read, setRead] = useState(initial);
  const [parts, setParts] = useState(initial.parts);
  const [next, setNext] = useState(initial.next);
  if (read !== initial) {
    setRead(initial);
    setParts(initial.parts);
    setNext(initial.next);
  }
  const more = useQuery<KnowledgeFileTextDto>();
  const first = parts[0]?.position ?? 0;
  const { total, knowledgeFileId } = initial;
  const gone = opened !== undefined && !parts.some((p) => p.position === opened - 1);

  const place = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The browser goes to the address's `#part` only when it loads the page itself.
    place.current?.focus({ preventScroll: true });
    place.current?.scrollIntoView({ block: 'center' });
  }, [opened, knowledgeFileId]);

  const load = (from: number, before: boolean) => {
    more.load(
      () => getKnowledgeFileText({ knowledgeFileId, from }),
      (text) => {
        if (before) {
          setParts((all) => [...text.parts.filter((p) => p.position < first), ...all]);
          return;
        }
        setParts((all) => [...all, ...text.parts]);
        setNext(text.next);
      },
    );
  };

  if (parts.length === 0) return <p className="text-text-muted">{t('noText')}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {gone ? <NoticeBand tone="plain" title={t('partGone')} /> : null}
      {first > 0 ? (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={() => {
            load(Math.max(0, first - PARTS_PER_READ), true);
          }}
        >
          {t('before')}
        </Button>
      ) : null}
      {parts.map((part) => {
        const number = part.position + 1;
        const here = number === opened;
        // A short file is one part, which needs no number.
        const name = [total > 1 ? t('part', { part: number, total }) : '', here ? t('opened') : '']
          .filter((words) => words !== '')
          .join('. ');
        return (
          <section
            key={part.position}
            id={partId(number)}
            aria-labelledby={name === '' ? undefined : `${partId(number)}-name`}
            className={cn(
              'flex min-w-0 scroll-mt-24 flex-col gap-1',
              here && 'border-accent bg-surface-2 rounded-md border-l-3 px-4 py-3',
            )}
          >
            {name === '' ? null : (
              <h3
                ref={here ? place : undefined}
                id={`${partId(number)}-name`}
                tabIndex={here ? -1 : undefined}
                className="text-text-muted text-caption font-normal outline-none"
              >
                {name}
              </h3>
            )}
            <p className="break-words whitespace-pre-line">
              {here && find !== '' ? <Marked text={part.text} find={find} /> : part.text}
            </p>
          </section>
        );
      })}
      <FailureMessage failure={more.failure} />
      {next === null ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={() => {
            load(next, false);
          }}
        >
          {t('after')}
        </Button>
      )}
    </div>
  );
}
