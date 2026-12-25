'use client';

import type { AccountDuplicatesDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { unmergeCustomers } from '../../actions/duplicates';
import { formatDateTime } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

/**
 * The records joined with this customer (CRM-03), each with the button that takes the joining back,
 * but for one a person's erasure reached, which nothing brings back.
 */
export function JoinedRecords({ initial }: { initial: AccountDuplicatesDto }) {
  const t = useTranslations('duplicates');
  const router = useRouter();
  const [undoing, setUndoing] = useState<string>();
  const undo = useCommand(unmergeCustomers);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <FailureMessage failure={undo.failure} />
      <ul className="flex flex-col gap-3">
        {initial.merges.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words">
              {m.mergedAccountName === null
                ? t('mergedFromUnnamed', { when: formatDateTime(m.mergedAt) })
                : t('mergedFrom', { name: m.mergedAccountName, when: formatDateTime(m.mergedAt) })}
            </span>
            {initial.canMerge && m.undoable ? (
              <Button
                size="sm"
                variant="secondary"
                pending={undo.pending && undoing === m.id}
                onClick={() => {
                  setUndoing(m.id);
                  undo.run({ entityId: m.entityId, mergeId: m.id }, () => {
                    toast.success(t('undoneToast'));
                    router.refresh();
                  });
                }}
              >
                {t('undo')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
