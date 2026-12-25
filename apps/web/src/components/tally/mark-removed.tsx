'use client';

import type { HeldTallySnapshotDto, HeldTallyVoucherPageDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { confirmTallySnapshot } from '../../actions/tally';
import { formatCount } from '../../screens/format-count';
import { AskedQuestion } from '../finance/asked-question';
import { useAsking } from '../finance/use-asking';

/**
 * Confirm a held daily check (`tally.snapshot.confirm`), on the page that lists its records: they
 * are marked removed here. The question says how many, and how many payments that takes off their
 * orders, as the page was read; those records and those orders are marked, or nothing is and the
 * question says what changed. Where the page lists only the first of them it says so, since the
 * person agrees to all.
 */
export function MarkRemoved({
  check,
  shown,
  listed,
  back,
}: {
  check: Pick<HeldTallySnapshotDto, 'entityId' | 'snapshotId' | 'tallyCompany' | 'wouldRemove'>;
  /** What marking them does, as the page was read. */
  shown: Pick<HeldTallyVoucherPageDto, 'recordsMarked' | 'paymentsUndone' | 'mark'>;
  /** How many of the check's records the page lists, when it does not list them all. */
  listed?: number;
  /** Where the page goes once it is done: the checks that wait. */
  back: Route;
}) {
  const t = useTranslations('tallyChecks');
  const common = useTranslations('common');
  const { ask, run, question } = useAsking(confirmTallySnapshot);
  const { recordsMarked, paymentsUndone, mark } = shown;
  return (
    <>
      <Button variant="secondary" onClick={ask}>
        {t('markRemoved', { count: recordsMarked })}
      </Button>
      <AskedQuestion
        {...question}
        serious
        title={t('confirmDialog.title', { company: check.tallyCompany })}
        detail={[
          t('confirmDialog.records', { count: recordsMarked }),
          ...(listed === undefined
            ? []
            : [
                t('confirmDialog.listed', {
                  shown: formatCount(listed),
                  all: formatCount(check.wouldRemove),
                }),
              ]),
          t('confirmDialog.payments', { count: paymentsUndone }),
        ].join(' ')}
        confirmLabel={t('confirmDialog.submit')}
        keepLabel={common('notNow')}
        onConfirm={() => {
          run(
            {
              entityId: check.entityId,
              snapshotId: check.snapshotId,
              shown: { recordsMarked, paymentsUndone, mark },
            },
            (done) => t('confirmed', { count: done.tombstoned }),
            back,
          );
        }}
      />
    </>
  );
}
