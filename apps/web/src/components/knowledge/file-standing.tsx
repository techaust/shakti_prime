'use client';

import type { KnowledgeFileDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import { ErrorFact } from '../screens/failure';

/** Where a file stands when it is not simply ready, and why, at the top of its page. */
export function FileStanding({ file }: { file: KnowledgeFileDto }) {
  const t = useTranslations('knowledge.file');
  const why = file.errorReason === null ? undefined : <ErrorFact reason={file.errorReason} />;
  return (
    <>
      {file.state === 'waiting' ? (
        <WaitBand tone="others" title={t('waiting.title')} detail={t('waiting.detail')} />
      ) : file.state === 'failed' ? (
        <WaitBand tone="failed" title={t('notRead')} detail={why} />
      ) : file.state === 'unavailable' ? (
        <WaitBand tone="others" title={t('waitsForSearch')} detail={why} />
      ) : file.state === 'archived' ? (
        <NoticeBand tone="plain" title={t('archived.title')} detail={t('archived.detail')} />
      ) : null}
    </>
  );
}

/** The same in a word, beside the file's name. */
export function FileBadge({ state }: { state: KnowledgeFileDto['state'] }) {
  const t = useTranslations('knowledge.state');
  return (
    <StatusBadge tone={state === 'failed' ? 'danger' : state === 'waiting' ? 'info' : 'neutral'}>
      {t(state)}
    </StatusBadge>
  );
}
