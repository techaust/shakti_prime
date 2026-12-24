'use client';

import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { approvePriceList, archivePriceList, readPriceSheet } from '../../actions/pricing';
import { useSayError } from '../../i18n/use-error-words';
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
 * without a price, which the button says again. A price typed and not saved is mended first,
 * and one being saved is waited for.
 */
export function ApproveList({ priceListId, listName, from }: Named & { from: string }) {
  const t = useTranslations('priceMaster.sheet');
  const sayError = useSayError();
  const shell = useTranslations('shell');
  const router = useRouter();
  const { allSaved, closed } = useTyped();
  const { run, pending, failure } = useCommand(approvePriceList, priceListId);
  const refusal = useRefusal(failure);
  const [missing, setMissing] = useState<number | undefined>();
  const [counting, setCounting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // What is on its way is waited for. What the list leaves out is counted as the question is asked:
  // over the whole list, whatever the page shows of it, and a price may be typed meanwhile.
  async function ask() {
    setCounting(true);
    const answer = (await allSaved())
      ? await settle(() => readPriceSheet({ priceListId, limit: 1 }))
      : undefined;
    const ready = await allSaved();
    setCounting(false);
    if (answer === undefined || !ready) toast.error(t('unsavedFirst'));
    else if (answer.ok) setMissing(answer.data.counts?.not_priced ?? 0);
    else toast.error(sayError(answer.error, answer.reference));
  }

  async function approve() {
    if (!(await allSaved())) {
      setMissing(undefined);
      toast.error(t('unsavedFirst'));
      return;
    }
    run({ priceListId }, () => {
      setMissing(undefined);
      toast.success(t('approveQuestion.done', { list: listName }));
      router.refresh();
    });
  }

  if (closed !== undefined) return null;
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
        error={refusal}
        failed={shell('moreFailed')}
        returnFocusTo={() => [button.current, document.getElementById('main-content')]}
        onConfirm={() => void approve()}
      />
    </>
  );
}

/** Withdraws a draft or a list that has not started; it never prices a quote. */
export function SheetMore({ priceListId, listName }: Named) {
  const t = useTranslations('priceMaster.sheet');
  const words = useTranslations('catalogue');
  const shell = useTranslations('shell');
  const router = useRouter();
  const { run, pending, failure } = useCommand(archivePriceList, priceListId);
  const refusal = useRefusal(failure);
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
        error={refusal}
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
