'use client';

import type { KnowledgeFileDetailDto, KnowledgeFileFactsDto } from '@shakti/contracts';
import { Field, Textarea } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { correctKnowledgeTranscript, recheckKnowledgeFile } from '../../actions/knowledge';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { CORRECT_FORM } from './parts';

/** The longest transcript a person may save (`KNOWLEDGE_TRANSCRIPT_MAX_CHARS`). */
const TRANSCRIPT_MAX = 100_000;

/**
 * The words of a recording, corrected in one box that grows with them. The page's own buttons
 * save it and leave it, so they stay in reach of the thumb. Words a colleague corrected meanwhile
 * are not saved over unread: the file is read again, theirs stand under the box, and what was
 * typed stays in it.
 */
export function CorrectWords({
  file,
  entityId,
  onPending,
  onReread,
  onSaved,
}: {
  file: KnowledgeFileDetailDto;
  /** The company the request acts for. */
  entityId: number;
  onPending: (pending: boolean) => void;
  /** The file read again, since a colleague had corrected it. */
  onReread: (file: KnowledgeFileFactsDto) => void;
  onSaved: (file: KnowledgeFileDetailDto) => void;
}) {
  const t = useTranslations('knowledge.correcting');
  const now = file.transcript ?? '';
  const [before] = useState(now);
  const [typed, setTyped] = useState<string>();
  const text = typed ?? now;
  const [missing, setMissing] = useState(false);
  const correct = useCommand(correctKnowledgeTranscript, `transcript-${file.id}`);
  const again = useQuery<KnowledgeFileFactsDto>();
  const { seen, changed, otherFailure } = useAsRead(
    { transcriptCorrectedAt: file.transcriptCorrectedAt },
    correct.failure,
    { transcriptCorrectedAt: { label: t('label') } },
    () => {
      again.load(() => recheckKnowledgeFile(file.id), onReread);
    },
  );
  const guard = useLeaveGuard(typed !== undefined && typed !== now);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  useEffect(() => {
    onPending(correct.pending);
  }, [correct.pending, onPending]);
  return (
    <>
      {guard.question}
      <form
        id={CORRECT_FORM}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (correct.pending) return;
          if (text.trim() === '') {
            setMissing(true);
            return;
          }
          setMissing(false);
          // Answers the words as they are kept, their numbers covered.
          correct.run({ entityId, knowledgeFileId: file.id, transcript: text, seen }, onSaved);
        }}
      >
        <Field
          id="knowledge-file-words"
          label={t('label')}
          helper={t('hint')}
          error={missing ? t('missing') : undefined}
        >
          <Textarea
            ref={box}
            value={text}
            maxLength={TRANSCRIPT_MAX}
            spellCheck={false}
            className="max-h-96 [field-sizing:content]"
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </Field>
        {changed === undefined ? null : <ChangedFacts {...changed} />}
        {now === before || typed === undefined || changed !== undefined ? null : (
          <section aria-labelledby="knowledge-file-kept" className="flex flex-col gap-1">
            <h3 id="knowledge-file-kept" className="font-semibold">
              {t('keptNow')}
            </h3>
            <p className="text-text-muted">{t('keptNowHint')}</p>
            <p className="bg-surface-2 max-w-form rounded-lg px-4 py-3 break-words whitespace-pre-line">
              {now}
            </p>
          </section>
        )}
        <FailureMessage failure={otherFailure ?? again.failure} />
      </form>
    </>
  );
}
