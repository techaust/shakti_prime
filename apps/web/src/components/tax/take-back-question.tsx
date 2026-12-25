'use client';

import { toast, type ReturnFocusTo } from '@shakti/ui';
import { keepDates } from '@shakti/ui/keep-dates';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { takeBackCompositeRule, takeBackTaxRate } from '../../actions/tax';
import { useFailureSentence } from '../companies/failure-sentence';
import { useCommand } from '../screens/use-command';

/** The longest reason the command keeps. */
const REASON_MAX = 300;

/**
 * The question before a rate or a split nobody has used is taken back: what applies in its place,
 * and why it goes, which the activity log keeps. Drawn for one opening.
 */
export function TakeBackQuestion({
  kind,
  id,
  title,
  detail,
  focusAfter,
  returnFocusTo,
  onDone,
  onClose,
}: {
  kind: 'rate' | 'rule';
  id: string;
  title: string;
  detail: string;
  /** Once it is taken back: its own button goes with it. */
  focusAfter: ReturnFocusTo;
  returnFocusTo: ReturnFocusTo;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('taxSettings.takeBack');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(
    kind === 'rate' ? takeBackTaxRate : takeBackCompositeRule,
  );
  const done = useRef(false);
  const refusal = useFailureSentence(failure);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={title}
      detail={keepDates(detail)}
      confirmLabel={t('confirm')}
      keepLabel={t(kind === 'rate' ? 'keepRate' : 'keepRule')}
      pending={pending}
      error={refusal}
      reason={{
        label: t('reason'),
        helper: t('reasonHelper'),
        required: true,
        maxLength: REASON_MAX,
        missingText: t('reasonMissing'),
      }}
      onConfirm={(reason) => {
        run({ ...(kind === 'rate' ? { taxRateId: id } : { compositeRuleId: id }), reason }, () => {
          toast.success(t(kind === 'rate' ? 'rateDone' : 'ruleDone'));
          done.current = true;
          onDone();
        });
      }}
      focusAfter={() => (done.current ? focusAfter() : [])}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
