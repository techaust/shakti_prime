'use client';

import type { KnowledgeFileDetailDto } from '@shakti/contracts';
import { Field, Textarea } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { correctKnowledgeTranscript } from '../../actions/knowledge';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { CORRECT_FORM } from './parts';

/** The longest transcript a person may save (`KNOWLEDGE_TRANSCRIPT_MAX_CHARS`). */
const TRANSCRIPT_MAX = 100_000;

/**
 * The words of a recording, corrected in one box that grows with them. The page's own buttons
 * save it and leave it, so they stay in reach of the thumb.
 */
export function CorrectWords({
  file,
  entityId,
  onPending,
  onSaved,
}: {
  file: KnowledgeFileDetailDto;
  /** The company the request acts for. */
  entityId: number;
  onPending: (pending: boolean) => void;
  onSaved: (file: KnowledgeFileDetailDto) => void;
}) {
  const t = useTranslations('knowledge.correcting');
  const before = file.transcript ?? '';
  const [text, setText] = useState(before);
  const [missing, setMissing] = useState(false);
  const correct = useCommand(correctKnowledgeTranscript, `transcript-${file.id}`);
  const guard = useLeaveGuard(text !== before);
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
          correct.run({ entityId, knowledgeFileId: file.id, transcript: text }, onSaved);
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
            className="field-sizing-content max-h-96"
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </Field>
        <FailureMessage failure={correct.failure} />
      </form>
    </>
  );
}
