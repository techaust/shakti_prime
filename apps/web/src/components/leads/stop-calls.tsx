'use client';

import type { Account360Dto, ConsentDto, LeadPageDto } from '@shakti/contracts';
import { toast, type ReturnFocusTo } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { loadAccount360, withdrawConsent } from '../../actions/crm';
import type { ErrorKey } from '../../i18n/types';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * Customer asked for no more calls (docs/runs/phase7/vs-leads.md, question Q2). Where their
 * agreement to calls is on record it ends, and nobody calls them on any lead. Where none is, there
 * is nothing to end, so the question leads to closing this lead as lost.
 */
export function StopCallsDialog({
  lead,
  returnFocusTo,
  onStopped,
  onLose,
  onClose,
}: {
  lead: LeadPageDto;
  returnFocusTo: ReturnFocusTo;
  onStopped: () => void;
  onLose: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('leadPage.stopCalls');
  const errors = useTranslations('errors');
  const common = useTranslations('common');
  const { load, failure: unread } = useQuery<Account360Dto>();
  const { run, pending, failure } = useCommand<ConsentDto>(withdrawConsent);
  const [agreed, setAgreed] = useState<readonly ConsentDto[]>();
  const { accountId, entityId, customerName: name } = lead;
  useEffect(() => {
    load(
      () => loadAccount360({ accountId, entityId }),
      (customer) => {
        setAgreed(
          customer.consents.filter(
            (consent) => consent.channel === 'call' && consent.withdrawnAt === null,
          ),
        );
      },
    );
  }, [load, accountId, entityId]);

  /** One consent after the other: a service one and a sales one may both be on record. */
  function stop(left: readonly ConsentDto[]) {
    const [first, ...rest] = left;
    if (first === undefined) {
      toast.success(t('done', { name }));
      onStopped();
      return;
    }
    run({ accountId, entityId, consentId: first.id }, () => {
      setAgreed(rest);
      stop(rest);
    });
  }

  const none = agreed?.length === 0;
  const refused = failure ?? unread;
  const key = refused?.error as ErrorKey | undefined;
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('title', { name })}
      detail={agreed === undefined ? t('reading') : t(none ? 'none' : 'detail', { name })}
      confirmLabel={t(none ? 'lose' : 'confirm')}
      keepLabel={t('keep')}
      serious
      pending={pending || (agreed === undefined && unread === undefined)}
      error={key === undefined ? undefined : errors(errors.has(key) ? key : 'internal')}
      failed={common('openFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        if (agreed === undefined) return;
        if (none) onLose();
        else stop(agreed);
      }}
    />
  );
}
