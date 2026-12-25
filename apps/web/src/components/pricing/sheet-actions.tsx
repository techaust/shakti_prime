'use client';

import type { AsReadChange, DraftAsRead, PriceListAsRead } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { approvePriceList, archivePriceList, readPriceSheet } from '../../actions/pricing';
import { useSayError } from '../../i18n/use-error-words';
import { PRICES_BY_OTHERS_SHOWN } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { PRICE_LISTS } from '../../screens/prices';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { settle } from '../screens/settle';
import { PageMore } from '../shell/page-more';
import { useTyped } from './price-sheet';

interface Named {
  priceListId: string;
  listName: string;
}

type SetByOthers = DraftAsRead['setByOthers'];

/** The prices others set last, as a refusal gives them. */
const setByOthersIn = ({ now }: AsReadChange) => (now.setByOthers ?? []) as SetByOthers;

/** Whether these few hold each price set since `asked`: else more were set than they show. */
const showsEach = (now: SetByOthers, asked: DraftAsRead | undefined): boolean =>
  now.length < PRICES_BY_OTHERS_SHOWN ||
  now.some(({ id }) => asked?.setByOthers.some((read) => read.id === id) === true);

/** A refusal of the question as it stands now, not of the last time it was asked. */
const failureSince = (failure: CommandFailure | undefined, attempt: number) =>
  failure !== undefined && failure.attempt > attempt ? failure : undefined;

/**
 * Approves the draft, once the person has read when it starts and how many items and kits it leaves
 * without a price, which the button says again. A price typed and not saved is mended first,
 * and one being saved is waited for.
 */
export function ApproveList({
  priceListId,
  listName,
  from,
  setByOthers,
}: Named & {
  from: string;
  /** The prices others set last, as this page was opened: one set since is asked about first. */
  setByOthers: SetByOthers;
}) {
  const t = useTranslations('priceMaster.sheet');
  const sayError = useSayError();
  const shell = useTranslations('shell');
  const router = useRouter();
  const { allSaved, closed } = useTyped();
  const { run, pending, failure: last } = useCommand(approvePriceList, priceListId);
  // What the question was asked of: the page may be read again under it.
  const [asked, setAsked] = useState<DraftAsRead>();
  const [before, setBefore] = useState(0);
  const failure = failureSince(last, before);
  // More prices than the question can show are only named: they are read on the page, and until
  // then no press agrees to them.
  const [tooMany, setTooMany] = useState(false);
  const more =
    failure?.asRead === undefined ? tooMany : !showsEach(setByOthersIn(failure.asRead), asked);
  if (more !== tooMany) setTooMany(more);
  const prices = (all: SetByOthers) =>
    all.length === 0 ? (
      t('approveQuestion.noneByOthers')
    ) : (
      <ul>
        {all.map(({ id, name, price }) => (
          <li key={id}>{t('closed.notSavedLine', { name, typed: formatRupees(price) })}</li>
        ))}
      </ul>
    );
  const { seen, changed, otherFailure } = useAsRead<DraftAsRead>(
    asked ?? { notPriced: 0, setByOthers },
    failure,
    {
      notPriced: { label: t('views.not_priced'), show: String },
      setByOthers: {
        label: t('approveQuestion.setByOthers'),
        ...(more ? {} : { show: prices }),
      },
    },
    // The list stands behind the question: it is read again there, with what was typed kept.
    () => {
      setAsked(undefined);
      router.refresh();
    },
  );
  const { notPriced } = seen;
  const refusal = useRefusal(otherFailure);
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
    else if (answer.ok) {
      setBefore(last?.attempt ?? 0);
      setAsked({ notPriced: answer.data.counts?.not_priced ?? 0, setByOthers });
    } else toast.error(sayError(answer.error, answer.reference));
  }

  async function approve() {
    if (!(await allSaved())) {
      setAsked(undefined);
      toast.error(t('unsavedFirst'));
      return;
    }
    run(
      { priceListId, seen },
      () => {
        setAsked(undefined);
        toast.success(t('approveQuestion.done', { list: listName }));
        router.refresh();
      },
      {
        subject: JSON.stringify(seen),
        onFailed: (refused) => {
          // The rows behind the question show what it tells of.
          if (refused.asRead !== undefined) router.refresh();
        },
      },
    );
  }

  if (closed !== undefined) return null;
  return (
    <>
      <Button ref={button} pending={counting} onClick={() => void ask()}>
        {t('approve')}
      </Button>
      <Question
        open={asked !== undefined}
        onOpenChange={(open) => {
          if (!open) setAsked(undefined);
        }}
        title={t('approveQuestion.title', { list: listName })}
        detail={
          <>
            {t('approveQuestion.detail', { from })}{' '}
            {notPriced === 0
              ? t('approveQuestion.all')
              : t('approveQuestion.missing', { count: notPriced })}
          </>
        }
        confirmLabel={
          notPriced === 0
            ? t('approveQuestion.confirm')
            : t('approveQuestion.confirmMissing', { count: notPriced })
        }
        keepLabel={t('approveQuestion.keep')}
        pending={pending}
        error={refusal}
        changed={changed}
        failed={shell('moreFailed')}
        returnFocusTo={() => [button.current, document.getElementById('main-content')]}
        onConfirm={() => void approve()}
      />
    </>
  );
}

/** Withdraws a draft or a list that has not started; it never prices a quote. */
export function SheetMore({ priceListId, listName, state: stateNow }: Named & PriceListAsRead) {
  const t = useTranslations('priceMaster.sheet');
  const words = useTranslations('catalogue');
  const lists = useTranslations('priceMaster');
  const shell = useTranslations('shell');
  const router = useRouter();
  const { run, pending, failure: last } = useCommand(archivePriceList, priceListId);
  const [asking, setAsking] = useState(false);
  // As the question was asked: the page may be read again under it.
  const [state, setState] = useState(stateNow);
  const [before, setBefore] = useState(0);
  const failure = failureSince(last, before);
  const { seen, changed, otherFailure } = useAsRead<PriceListAsRead>({ state }, failure, {
    state: { label: lists('listsPage.columns.state'), show: (now) => lists(`state.${now}`) },
  });
  const refusal = useRefusal(otherFailure);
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
              setState(stateNow);
              setBefore(last?.attempt ?? 0);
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
        changed={changed}
        failed={shell('moreFailed')}
        returnFocusTo={moreButton(label)}
        onConfirm={() => {
          run(
            { priceListId, seen },
            () => {
              toast.success(t('withdrawQuestion.done', { list: listName }));
              router.push(PRICE_LISTS);
            },
            { subject: seen.state },
          );
        }}
      />
    </>
  );
}
