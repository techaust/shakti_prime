'use client';

import type { ReturnAnswer } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { answerReturn } from '../../actions/returns';
import { FailureWords } from '../screens/save-failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';

/**
 * Puts the answer of one item right: what was to be sent again is credited, or the other way round.
 * The command refuses it once a dispatch or a credit note rests on the answer.
 */
export function ChangeAnswer({
  entityId,
  returnId,
  lineId,
  item,
  answer,
}: {
  entityId: number;
  returnId: string;
  lineId: string;
  item: string;
  answer: ReturnAnswer;
}) {
  const t = useTranslations('returns.answer');
  const common = useTranslations('common');
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [asked, setAsked] = useState(0);
  const [open, setOpen] = useState(false);
  const change = useCommand(answerReturn, String(asked));
  const { seen, changed, otherFailure } = useAsRead({ answer }, change.failure, {
    answer: { label: t('now'), show: (value: ReturnAnswer) => t(`${value}.name`) },
  });
  const next = answer === 'again' ? 'credited' : 'again';
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        size="sm"
        aria-label={t(`change.${next}.label`, { item })}
        onClick={() => {
          setAsked((n) => n + 1);
          setOpen(true);
        }}
      >
        {t(`change.${next}.open`)}
      </Button>
      <Question
        open={open}
        onOpenChange={(on) => {
          setOpen(on);
          // A colleague answered it meanwhile: the page is read again with their answer.
          if (!on && change.failure !== undefined) router.refresh();
        }}
        title={t(`change.${next}.question`, { item })}
        detail={t(`change.${next}.detail`)}
        confirmLabel={t(`change.${next}.confirmButton`)}
        keepLabel={common('notNow')}
        pending={change.pending}
        error={otherFailure === undefined ? undefined : <FailureWords failure={otherFailure} />}
        changed={changed}
        returnFocusTo={() => [button.current]}
        failed={common('openFailed')}
        onConfirm={() => {
          // Somebody gave this answer already: nothing is left to change.
          if (seen.answer === next) {
            setOpen(false);
            router.refresh();
            return;
          }
          change.run({ entityId, returnId, lineId, answer: next, seen }, () => {
            setOpen(false);
            toast.success(t(`change.${next}.done`, { item }));
            router.refresh();
          });
        }}
      />
    </>
  );
}
