'use client';

import type { KnowledgeFileDto } from '@shakti/contracts';
import { StatusBadge, type StatusTone } from '@shakti/ui';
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

/** How each state of a file stands out. */
const FILE_TONE: Readonly<Record<KnowledgeFileDto['state'], StatusTone>> = {
  waiting: 'info',
  indexed: 'success',
  failed: 'danger',
  unavailable: 'warning',
  archived: 'neutral',
};

/** The same in a word, beside the file's name. */
export function FileBadge({ state }: { state: KnowledgeFileDto['state'] }) {
  const t = useTranslations('knowledge.state');
  return <StatusBadge tone={FILE_TONE[state]}>{t(state)}</StatusBadge>;
}
