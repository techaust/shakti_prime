'use client';

import { toast } from '@shakti/ui';
import { loadQuestionDialog, Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { archiveKnowledgeFile } from '../../actions/knowledge';
import { filesHref } from '../../screens/knowledge';
import { apart } from '../assistants/apart';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/** All that the question needs, so that it is there when the signal has gone by then. */
export const loadWhole = loadQuestionDialog;

/** The question before a file leaves the list and the search; its answer goes back to Files. */
export function ArchiveFile({
  open,
  onOpenChange,
  file,
  entityId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: { id: string; title: string };
  /** The company the request acts for. */
  entityId: number;
}) {
  const t = useTranslations('knowledge.file.archive');
  const router = useRouter();
  const { run, pending, failure } = useCommand(archiveKnowledgeFile);
  return (
    <Question
      open={open}
      onOpenChange={onOpenChange}
      title={t('title')}
      detail={t.rich('detail', { title: file.title, ...apart })}
      confirmLabel={t('archiveButton')}
      keepLabel={t('keepIt')}
      serious
      pending={pending}
      error={failure === undefined ? undefined : <FailureMessage failure={failure} />}
      failed={t('failed')}
      onConfirm={() => {
        run({ entityId, knowledgeFileId: file.id }, () => {
          toast(t('done'));
          router.push(filesHref());
        });
      }}
    />
  );
}
