'use client';

import type { ExpenseApprovalClaimDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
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
import { AskedQuestion } from './asked-question';
import { useAsking } from './use-asking';

/** The claim a question is about. */
type AskedClaim = Pick<ExpenseApprovalClaimDto, 'id' | 'entityId' | 'person' | 'total'>;

/** The step the page showed a claim at, which a refusal of it is held to. */
type AskedStep = Extract<ExpenseApprovalClaimDto['state'], 'submitted' | 'manager_approved'>;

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
  const { ask, run, question } = useAsking(
    step === 'manager' ? managerApproveExpenseClaim : accountsApproveExpenseClaim,
  );
  const total = formatRupees(claim.total);
  return (
    <>
      <Button
        {...(onRow ? { size: 'sm', variant: 'secondary' } : {})}
        aria-label={onRow ? t('ofPerson', { person: claim.person }) : undefined}
        onClick={ask}
      >
        {onRow ? t('open') : t('openSum', { total })}
      </Button>
      <AskedQuestion
        {...question}
        title={t('question', { total, person: claim.person })}
        detail={t(`next.${step}`)}
        confirmLabel={t('confirmButton')}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run({ id: claim.id, entityId: claim.entityId }, () => t(`done.${step}`));
        }}
      />
    </>
  );
}

/**
 * Turn down a whole claim with the reason its person reads on My expenses. It is final: to be
 * paid, the person makes a new claim.
 */
export function TurnDownClaim({ claim, step }: { claim: AskedClaim; step: AskedStep }) {
  const t = useTranslations('finance.expenses.turnDown');
  const { ask, run, question } = useAsking(rejectExpenseClaim);
  const [tooShort, setTooShort] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setTooShort(false);
          ask();
        }}
      >
        {t('open')}
      </Button>
      <AskedQuestion
        {...question}
        {...(tooShort ? { error: t('reasonMissing') } : {})}
        serious
        title={t('question', { person: claim.person })}
        detail={t('detail')}
        confirmLabel={t('confirmButton')}
        keepLabel={t('keep')}
        reason={{
          label: t('reason'),
          helper: t('reasonHelper'),
          required: true,
          maxLength: EXPENSE_REJECTION_REASON_MAX,
          missingText: t('reasonMissing'),
        }}
        onConfirm={(reason) => {
          const short = reason.length < EXPENSE_REJECTION_REASON_MIN;
          setTooShort(short);
          if (short) return;
          run({ id: claim.id, entityId: claim.entityId, step, reason }, () => t('done'));
        }}
      />
    </>
  );
}
