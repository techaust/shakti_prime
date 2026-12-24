'use client';

import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { approvePriceList, archivePriceList, readPriceSheet } from '../../actions/pricing';
import type { ErrorKey } from '../../i18n/types';
import { PRICE_LISTS } from '../../screens/prices';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { useCommand } from '../screens/use-command';
import { settle } from '../screens/settle';
import { PageMore } from '../shell/page-more';
import { useTyped } from './price-sheet';

interface Named {
  priceListId: string;
  listName: string;
}

/**
 * Approves the draft, once the person has read when it starts and how many items and kits it leaves
 * without a price, which the button says again. A price typed and not saved is mended first.
 */
export function ApproveList({ priceListId, listName, from }: Named & { from: string }) {
  const t = useTranslations('priceMaster.sheet');
  const errors = useTranslations('errors');
  const shell = useTranslations('shell');
  const refusal = useRefusal();
  const router = useRouter();
  const { unsaved } = useTyped();
  const { run, pending, failure } = useCommand(approvePriceList, priceListId);
  const [missing, setMissing] = useState<number | undefined>();
  const [counting, setCounting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // What the list leaves out is counted as the question is asked: over the whole list, whatever
  // the page shows of it.
  async function ask() {
    if (unsaved.length > 0) {
      toast.error(t('unsavedFirst'));
      return;
    }
    setCounting(true);
    const answer = await settle(() => readPriceSheet({ priceListId, limit: 1 }));
    setCounting(false);
    if (answer.ok) setMissing(answer.data.counts?.not_priced ?? 0);
    else {
      const key: ErrorKey = answer.error;
      toast.error(errors(errors.has(key) ? key : 'internal'));
    }
  }

  return (
    <>
      <Button ref={button} pending={counting} onClick={() => void ask()}>
        {t('approve')}
      </Button>
      <Question
        open={missing !== undefined}
        onOpenChange={(open) => {
          if (!open) setMissing(undefined);
        }}
        title={t('approveQuestion.title', { list: listName })}
        detail={
          <>
            {t('approveQuestion.detail', { from })}{' '}
            {missing === undefined || missing === 0
              ? t('approveQuestion.all')
              : t('approveQuestion.missing', { count: missing })}
          </>
        }
        confirmLabel={
          missing === undefined || missing === 0
            ? t('approveQuestion.confirm')
            : t('approveQuestion.confirmMissing', { count: missing })
        }
        keepLabel={t('approveQuestion.keep')}
        pending={pending}
        error={refusal(failure)}
        failed={shell('moreFailed')}
        returnFocusTo={() => [button.current, document.getElementById('main-content')]}
        onConfirm={() => {
          run({ priceListId }, () => {
            setMissing(undefined);
            toast.success(t('approveQuestion.done', { list: listName }));
            router.refresh();
          });
        }}
      />
    </>
  );
}

/** Withdraws a draft or a list that has not started; it never prices a quote. */
export function SheetMore({ priceListId, listName }: Named) {
  const t = useTranslations('priceMaster.sheet');
  const words = useTranslations('catalogue');
  const shell = useTranslations('shell');
  const refusal = useRefusal();
  const router = useRouter();
  const { run, pending, failure } = useCommand(archivePriceList, priceListId);
  const [asking, setAsking] = useState(false);
  const label = words('moreFor', { name: listName });
  return (
    <>
      <PageMore
        label={label}
        items={[
          {
            id: 'withdraw',
            label: t('withdraw'),
            serious: true,
            onSelect: () => {
              setAsking(true);
            },
          },
        ]}
      />
      <Question
        open={asking}
        onOpenChange={setAsking}
        title={t('withdrawQuestion.title', { list: listName })}
        detail={t('withdrawQuestion.detail')}
        confirmLabel={t('withdrawQuestion.confirm')}
        keepLabel={t('withdrawQuestion.keep')}
        serious
        pending={pending}
        error={refusal(failure)}
        failed={shell('moreFailed')}
        returnFocusTo={moreButton(label)}
        onConfirm={() => {
          run({ priceListId }, () => {
            toast.success(t('withdrawQuestion.done', { list: listName }));
            router.push(PRICE_LISTS);
          });
        }}
      />
    </>
  );
}
