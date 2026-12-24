'use client';

import type { Account360Dto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { loadAccount360 } from '../../actions/crm';
import { warrantyClaimHref } from '../../screens/warranty';
import type { UploadLimitView } from '../companies/branding-dialog';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { CustomerDialog, type CustomerDialogKind } from './customer-dialogs';

const RaiseClaimDialog = dynamic(() =>
  import('../inventory/warranty-dialogs').then((m) => m.RaiseClaimDialog),
);

/** What a view or the menu opens: a change to the customer, or a warranty claim of theirs. */
export type CustomerQuestion = CustomerDialogKind | { kind: 'claim' };

/**
 * A dialog of a customer's page, with the customer read whole as they stand now, which no view of
 * the page does. Fetched with its first use, so the page ships only what it shows; while the
 * customer is read it says so, and a read that failed can be tried again.
 */
export function CustomerQuestionDialog({
  question,
  accountId,
  entityId,
  name,
  proofLimit,
  returnFocusTo,
  onClose,
  onChanged,
}: {
  question: CustomerQuestion;
  accountId: string;
  entityId: number;
  name: string;
  /** The limits of proof of consent, for whoever may record consent. */
  proofLimit: UploadLimitView | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations('customerPage');
  const common = useTranslations('common');
  const router = useRouter();
  const [whole, setWhole] = useState<Account360Dto>();
  const { load, failure } = useQuery<Account360Dto>();
  const read = useCallback(() => {
    load(() => loadAccount360({ accountId, entityId }), setWhole);
  }, [load, accountId, entityId]);
  useEffect(read, [read]);

  if (whole === undefined) {
    return (
      <Dialog
        open
        onOpenChange={(is) => {
          if (!is) onClose();
        }}
      >
        <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription>
              {t(failure === undefined ? 'opening' : 'notOpened')}
            </DialogDescription>
          </DialogHeader>
          {failure === undefined ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <>
              <FailureMessage failure={failure} />
              <DialogFooter>
                <Button onClick={read}>{t('tryAgain')}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    );
  }
  return question.kind === 'claim' ? (
    <RaiseClaimDialog
      entityId={entityId}
      on={{ kind: 'customer', accountId, sites: whole.sites }}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSaved={(claim) => {
        onClose();
        router.push(warrantyClaimHref(claim.entityId, claim.id));
      }}
    />
  ) : (
    <CustomerDialog
      dialog={question}
      view={whole}
      proofLimit={proofLimit}
      returnFocusTo={returnFocusTo}
      onDone={() => {
        onClose();
        onChanged();
      }}
      onCancel={onClose}
    />
  );
}
