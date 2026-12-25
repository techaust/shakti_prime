'use client';

import type { KnowledgeSearchDto } from '@shakti/contracts';
import { ListSkeleton } from '@shakti/ui/skeletons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { searchKnowledge } from '../../actions/knowledge';
import { askAboutHref } from '../../screens/ask-address';
import { foundPiece } from '../../screens/found-words';
import { fileHref } from '../../screens/knowledge';
import { apart } from '../assistants/apart';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { Marked } from './marked';

/**
 * How long the words rest before files are searched for them, on top of the box's own rest. Each
 * search is counted against the person's share of the day, so half a word is not worth one.
 */
const REST_MS = 700;

/**
 * The places inside files that are close to the words looked for: each opens its file there. The
 * search takes the words as a question and goes by meaning; with nothing close it says so, and a
 * person who may ask can put the same words to Ask. Render it with the words as its key.
 */
export function WordsInside({
  find,
  filtered,
  canAsk,
}: {
  find: string;
  /** A filter is on, which this search does not follow. */
  filtered: boolean;
  canAsk: boolean;
}) {
  const t = useTranslations('knowledge.found');
  const [answer, setAnswer] = useState<KnowledgeSearchDto>();
  const { load, failure } = useQuery<KnowledgeSearchDto>();
  useEffect(() => {
    const rest = window.setTimeout(() => {
      load(() => searchKnowledge({ query: find }), setAnswer);
    }, REST_MS);
    return () => {
      window.clearTimeout(rest);
    };
  }, [find, load]);

  const files = new Set(answer?.hits.map((hit) => hit.knowledgeFileId)).size;
  return (
    <section aria-labelledby="files-inside" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="files-inside" className="text-h3">
          {t('inside')}
        </h2>
        <p role="status" className="text-text-muted text-body-dense">
          {failure !== undefined
            ? ''
            : answer === undefined
              ? t('looking')
              : answer.available
                ? t('count', { count: files })
                : ''}
        </p>
      </div>
      <FailureMessage failure={failure} />
      {answer === undefined ? (
        failure === undefined ? (
          <ListSkeleton label={t('looking')} rows={2} />
        ) : null
      ) : !answer.available ? (
        <p className="text-text-muted">{t('notSwitchedOn')}</p>
      ) : (
        <>
          {answer.hits.length === 0 ? null : (
            <ol className="flex flex-col gap-4">
              {answer.hits.map((hit) => (
                <li
                  key={`${hit.knowledgeFileId}-${String(hit.position)}`}
                  className="max-w-form flex flex-col gap-1"
                >
                  <Link
                    href={fileHref(hit.knowledgeFileId, hit.position + 1, find)}
                    className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start font-medium break-words underline-offset-4 hover:underline"
                  >
                    {t.rich('place', { title: hit.title, part: hit.position + 1, ...apart })}
                  </Link>
                  <p className="break-words">
                    <Marked text={foundPiece(hit.text, find)} find={find} />
                  </p>
                </li>
              ))}
            </ol>
          )}
          <p className="text-text-muted flex flex-wrap items-center gap-x-1.5">
            {answer.hits.length === 0 ? null : <span>{t('noOther')}</span>}
            {canAsk ? (
              <span>
                {t('askHint')}{' '}
                <Link
                  href={askAboutHref(find)}
                  className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline underline-offset-4"
                >
                  {t('ask')}
                </Link>
              </span>
            ) : null}
          </p>
          {filtered ? <p className="text-text-muted text-body-dense">{t('allFiles')}</p> : null}
        </>
      )}
    </section>
  );
}
