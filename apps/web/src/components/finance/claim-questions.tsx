'use client';

import type { ExpenseApprovalClaimDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  accountsApproveExpenseClaim,
  managerApproveExpenseClaim,
  rejectExpenseClaim,
} from '../../actions/expense-approval';
import {
  EXPENSE_REJECTION_REASON_MAX,
  EXPENSE_REJECTION_REASON_MIN,
} from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { useCommand } from '../screens/use-command';
import { useFailureText } from './use-failure-text';

/** The claim a question is about. */
type AskedClaim = Pick<ExpenseApprovalClaimDto, 'id' | 'entityId' | 'person' | 'total'>;

/**
 * Approve a claim, on its page or on its row, at the step the reader may take: as its manager,
 * after which it goes to Accounts, or for Accounts, after which it is paid with its month. It asks
 * first, naming the person and the sum.
 */
export function ApproveClaim({
  claim,
  step,
  onRow = false,
}: {
  claim: AskedClaim;
  step: 'manager' | 'accounts';
  onRow?: boolean;
}) {
  const t = useTranslations('finance.expenses.approve');
  const common = useTranslations('common');
  const router = useRouter();
  const failureText = useFailureText();
  const { run, pending, failure } = useCommand(
    step === 'manager' ? managerApproveExpenseClaim : accountsApproveExpenseClaim,
  );
  const [asking, setAsking] = useState(false);
  const total = formatRupees(claim.total);
  return (
    <>
      <Button
        {...(onRow ? { size: 'sm', variant: 'secondary' } : {})}
        aria-label={onRow ? t('ofPerson', { person: claim.person }) : undefined}
        onClick={() => {
          setAsking(true);
        }}
      >
        {onRow ? t('open') : t('openSum', { total })}
      </Button>
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('question', { total, person: claim.person })}
        detail={t(`next.${step}`)}
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        pending={pending}
        error={failureText(failure)}
        failed={common('openFailed')}
        onConfirm={() => {
          run({ id: claim.id, entityId: claim.entityId }, () => {
            setAsking(false);
            toast.success(t(`done.${step}`));
            router.refresh();
          });
        }}
      />
    </>
  );
}

/**
 * Turn down a whole claim with the reason its person reads on My expenses. It is final: to be
 * paid, the person makes a new claim.
 */
export function TurnDownClaim({ claim }: { claim: AskedClaim }) {
  const t = useTranslations('finance.expenses.turnDown');
  const common = useTranslations('common');
  const router = useRouter();
  const failureText = useFailureText();
  const { run, pending, failure } = useCommand(rejectExpenseClaim);
  const [asking, setAsking] = useState(false);
  const [tooShort, setTooShort] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setTooShort(false);
          setAsking(true);
        }}
      >
        {t('open')}
      </Button>
      <Question
        open={asking}
        onOpenChange={setAsking}
        serious
        title={t('question', { person: claim.person })}
        detail={t('detail')}
        confirmLabel={t('confirm')}
        keepLabel={t('keep')}
        reason={{
          label: t('reason'),
          helper: t('reasonHelper'),
          required: true,
          maxLength: EXPENSE_REJECTION_REASON_MAX,
          missingText: t('reasonMissing'),
        }}
        pending={pending}
        error={tooShort ? t('reasonMissing') : failureText(failure)}
        failed={common('openFailed')}
        onConfirm={(reason) => {
          const short = reason.length < EXPENSE_REJECTION_REASON_MIN;
          setTooShort(short);
          if (short) return;
          run({ id: claim.id, entityId: claim.entityId, reason }, () => {
            setAsking(false);
            toast.success(t('done'));
            router.refresh();
          });
        }}
      />
    </>
  );
}
