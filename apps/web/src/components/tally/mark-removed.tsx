'use client';

import type { HeldTallySnapshotDto, HeldTallyVoucherPageDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { confirmTallySnapshot, listHeldTallyVouchers } from '../../actions/tally';
import { AskedQuestion } from '../finance/asked-question';
import { useAsking } from '../finance/use-asking';
import { useFailureText } from '../finance/use-failure-text';
import { useQuery } from '../screens/use-command';

/**
 * Confirm a held daily check (`tally.snapshot.confirm`), on the page that lists its records: they
 * are marked removed here. The question says how many, and how many payments that takes off their
 * orders, both counted again as the button is pressed: a payment matched or a record read from
 * Tally again since the page was opened changes them.
 */
export function MarkRemoved({
  check,
  count,
  back,
}: {
  check: Pick<HeldTallySnapshotDto, 'entityId' | 'snapshotId' | 'tallyCompany'>;
  /** How many records it marked when the page was read. */
  count: number;
  /** Where the page goes once it is done: the checks that wait. */
  back: Route;
}) {
  const t = useTranslations('tallyChecks');
  const common = useTranslations('common');
  const failureText = useFailureText();
  const recount = useQuery<HeldTallyVoucherPageDto>();
  const { ask, run, question } = useAsking(confirmTallySnapshot);
  const [counts, setCounts] = useState({ recordsMarked: count, paymentsUndone: 0 });

  useEffect(() => {
    if (recount.failure !== undefined) toast.error(failureText(recount.failure));
  }, [recount.failure, failureText]);

  return (
    <>
      <Button
        variant="secondary"
        pending={recount.pending}
        onClick={() => {
          if (recount.pending) return;
          recount.load(
            () => listHeldTallyVouchers({ snapshotId: check.snapshotId, limit: 1 }),
            ({ recordsMarked, paymentsUndone }) => {
              setCounts({ recordsMarked, paymentsUndone });
              ask();
            },
          );
        }}
      >
        {t('markRemoved', { count })}
      </Button>
      <AskedQuestion
        {...question}
        serious
        title={t('confirmDialog.title', { company: check.tallyCompany })}
        detail={`${t('confirmDialog.records', { count: counts.recordsMarked })} ${t(
          'confirmDialog.payments',
          { count: counts.paymentsUndone },
        )}`}
        confirmLabel={t('confirmDialog.submit')}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run(
            { entityId: check.entityId, snapshotId: check.snapshotId, shown: counts },
            (done) => t('confirmed', { count: done.tombstoned }),
            back,
          );
        }}
      />
    </>
  );
}
