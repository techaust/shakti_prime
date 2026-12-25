'use client';

import type { ReturnAnswer } from '@shakti/contracts';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { receiveReturn } from '../../actions/returns';
import { plainQty } from '../../screens/dispatch';
import { FormDialog } from '../dispatch/dispatch-actions';
import { useCommand } from '../screens/use-command';
import type { ReturnAskProps } from './return-tasks';
import { useReturnAsRead } from './use-return-as-read';

const ANSWERS = ['again', 'credited'] as const satisfies readonly ReturnAnswer[];

/** Sent again, or credited, each with what follows from it. */
export function useAnswerOptions() {
  const t = useTranslations('returns.answer');
  return ANSWERS.map((value) => ({
    value,
    label: t(`${value}.name`),
    detail: t(`${value}.note`),
  }));
}

/**
 * Goods a customer sent back are taken in, and the person says of each item whether it is sent again
 * or credited, which ends that part of the order (docs/runs/phase7/fu-goods-and-money.md, point 3).
 * Neither is chosen beforehand: the customer was asked, and the page cannot know.
 */
export function ReceiveDialog({ ret, returnFocusTo, onClose, onDone }: ReturnAskProps) {
  const t = useTranslations('returns.ask');
  const router = useRouter();
  const receive = useCommand(receiveReturn);
  const { seen, changed, otherFailure } = useReturnAsRead(ret.lines, receive.failure);
  const [answers, setAnswers] = useState<Readonly<Record<string, ReturnAnswer>>>({});
  const [tried, setTried] = useState(false);
  const options = useAnswerOptions();
  const said = ret.lines.flatMap(({ id }) => {
    const answer = answers[id];
    return answer === undefined ? [] : [{ lineId: id, answer }];
  });
  return (
    <FormDialog
      id="return-receive"
      title={t('receiveTitle')}
      intro={t('receiveNote')}
      confirm={t('receive')}
      pending={receive.pending}
      failure={otherFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={() => {
        setTried(true);
        if (said.length < ret.lines.length) return;
        receive.run(
          { entityId: ret.entityId, returnId: ret.id, answers: said, seen },
          () => {
            onDone(t('received'));
          },
          {
            // The items a colleague put on it meanwhile are asked about too.
            onFailed: (failure) => {
              if (failure.asRead === undefined) return;
              setTried(false);
              router.refresh();
            },
          },
        );
      }}
    >
      {ret.lines.map((line) => (
        <RadioField
          key={line.id}
          name={`answer-${line.id}`}
          legend={t('whatOf', { item: line.itemName, qty: plainQty(line.qty) })}
          value={answers[line.id]}
          onValueChange={(answer) => {
            setAnswers((now) => ({ ...now, [line.id]: answer }));
          }}
          options={options}
          error={tried && answers[line.id] === undefined ? t('answerMissing') : undefined}
        />
      ))}
      {changed === undefined ? null : <ChangedFacts {...changed} />}
    </FormDialog>
  );
}
