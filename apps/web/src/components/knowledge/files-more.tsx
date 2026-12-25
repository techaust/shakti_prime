'use client';

import type { KnowledgeFilePageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent } from 'react';
import { listKnowledgeFiles, recheckKnowledgeFiles } from '../../actions/knowledge';
import { filesOf, type FilesLook } from '../../screens/knowledge';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/** How often the list is read again while a file is being read for search. */
const REFRESH_MS = 4_000;

/** Under the list of files: the next page of it, and the first page read again while one waits. */
export function FilesMore({
  look,
  waiting,
  cursor,
  onFirst,
  onNext,
}: {
  look: FilesLook;
  /** A file of the list is being read for search. */
  waiting: boolean;
  /** Where the next page starts; null when the list is whole. */
  cursor: string | null;
  onFirst: (page: KnowledgeFilePageDto) => void;
  onNext: (page: KnowledgeFilePageDto) => void;
}) {
  const t = useTranslations('common');
  const more = useQuery<KnowledgeFilePageDto>();
  const { load: recheck } = useQuery<KnowledgeFilePageDto>();
  const first = useEffectEvent(onFirst);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      recheck(
        () => recheckKnowledgeFiles(filesOf(look)),
        (page) => {
          first(page);
        },
      );
    }, REFRESH_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [waiting, recheck, look]);
  return (
    <>
      <FailureMessage failure={more.failure} />
      {cursor === null ? null : (
        <Button
          variant="secondary"
          className="self-start"
          pending={more.pending}
          onClick={() => {
            more.load(() => listKnowledgeFiles({ ...filesOf(look), cursor }), onNext);
          }}
        >
          {t('loadMore')}
        </Button>
      )}
    </>
  );
}
