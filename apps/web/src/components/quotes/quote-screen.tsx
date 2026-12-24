'use client';

import type { LineAvailabilityDto, QuoteDto } from '@shakti/contracts';
import { Button, StatusBadge, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { MessagesIcon, QuotesIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { getQuote, requoteQuote, withdrawQuote } from '../../actions/quotes';
import { customerHref } from '../../screens/customers';
import { formatRupees } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { quoteBand, quoteEvents } from '../../screens/quote-record';
import { QUOTE_STATE_TONE, quoteHref } from '../../screens/quotes';
import type { UploadLimitView } from '../companies/branding-dialog';
import { useOpenFile } from '../files/use-open-file';
import { LinesWithTotals } from '../sales-builder/lines';
import { Day, dayValues, numberAndDay } from '../sales-lists/day';
import { Happened } from '../sales-lists/happened';
import { moreButton, useRefusal } from '../sales-lists/use-refusal';
import { FailureMessage } from '../screens/failure';
import { RecordNotice, RecordWatch, useRecord, useRecordCommand } from '../screens/record-watch';
import { settle } from '../screens/settle';
import { useFollowing } from '../screens/use-following';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));
// The signed copy's uploader is loaded only when someone records an acceptance.
const AcceptDialog = dynamic(() => import('./accept-dialog').then((m) => m.AcceptDialog));
// The send dialog, with its WhatsApp check, is loaded only when someone sends the quote.
const SendDialog = dynamic(() => import('./send-dialog').then((m) => m.SendDialog));

/** How often the page asks whether the document is ready, and how many times before it says so. */
const PDF_POLL_MS = 3_000;
const PDF_POLL_TRIES = 20;

type Asking = 'send' | 'accept' | 'requote' | 'withdraw';

export interface QuoteScreenProps {
  initial: QuoteDto;
  /** H2: each line's stock, as the reader may see it. */
  availability?: LineAvailabilityDto | undefined;
  company: string;
  /** The state of supply in words, as the quotation prints it. */
  placeOfSupply: string;
  /** The limits of a signed copy, for a caller who may record an acceptance. */
  acceptLimit?: UploadLimitView;
  /** The customer's WhatsApp chat, for someone who may answer it. */
  chatHref?: Route | undefined;
}

/**
 * The page of one quote (docs/03-roadmap-appendix/phase1.md §7.3): who it is for, what it waits for
 * and how much, in that order. The one main button is the step its state allows the caller: send it,
 * record the acceptance, quote again once it ran out, or open what it became. The document is made
 * by the render worker, so the page asks again every few seconds until it is there. The page says
 * what is stored: after a refusal or a lost answer it is read again before it offers a step.
 */
export function QuoteScreen(props: QuoteScreenProps) {
  const t = useTranslations('quotes.page');
  const { initial } = props;
  return (
    <RecordWatch
      version={[initial.state, initial.orderId, initial.lastChange.at].join(' ')}
      now={t(`nowIs.${initial.state}`)}
      lastChange={initial.lastChange}
    >
      <QuotePage {...props} />
    </RecordWatch>
  );
}

function QuotePage({
  initial,
  availability,
  company,
  placeOfSupply,
  acceptLimit,
  chatHref,
}: QuoteScreenProps) {
  const t = useTranslations('quotes');
  const orders = useTranslations('orders');
  const common = useTranslations('common');
  const router = useRouter();
  const [quote, setQuote, ahead] = useFollowing(initial);
  const { standing } = useRecord();
  // The quote answered here has moved on, and the rest of the page is still being read.
  const busy = standing === 'reading' || (ahead && quote.state !== initial.state);
  // Nobody knows whether the last step was saved: only looking again is offered, over the page.
  const unsure = standing === 'unsure';
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState<Asking | undefined>();
  const pdf = useOpenFile();
  const close = () => {
    setAsking(undefined);
  };

  // Until the document is attached, read the quote again every few seconds.
  const waiting = quote.pdfFileId === null && quote.state === 'draft';
  const arrived = useEffectEvent((found: QuoteDto | undefined) => {
    if (found !== undefined) setQuote(found);
    setTries((n) => n + 1);
  });
  useEffect(() => {
    if (!waiting || tries >= PDF_POLL_TRIES) return;
    // An answer that comes after the quote moved on is of a quote that is no more.
    let current = true;
    const timer = setTimeout(() => {
      void settle(() => getQuote({ entityId: quote.entityId, quoteId: quote.id })).then(
        (result) => {
          if (current) arrived(result.ok ? result.data : undefined);
        },
      );
    }, PDF_POLL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [waiting, tries, quote.entityId, quote.id]);

  const mayAccept = quote.canAccept && acceptLimit !== undefined;
  // Beside each other and More, "Open the quotation" and "Record acceptance" are a few pixels too
  // wide for one line on a phone.
  const phoneFit = 'max-md:tracking-tight';
  const ask = (what: Asking, label: string) => (
    <Button
      className={phoneFit}
      pending={busy}
      onClick={() => {
        setAsking(what);
      }}
    >
      {label}
    </Button>
  );
  const goTo = (href: Route, label: string) => (
    <Button asChild>
      <Link href={href}>{label}</Link>
    </Button>
  );
  /** The one main button, by the state of the quote and what the caller may do. */
  const primary = (): ReactNode => {
    if (unsure) return null;
    if (quote.canSend) return ask('send', t('page.send'));
    if (mayAccept) return ask('accept', orders('accept.open'));
    if (quote.state === 'expired' && quote.canRequote) return ask('requote', t('page.requote'));
    if (quote.orderId !== null) {
      return goTo(orderHref(quote.entityId, quote.orderId), t('page.openOrder'));
    }
    if (quote.supersededById !== null) {
      return goTo(quoteHref(quote.entityId, quote.supersededById), t('page.openNewer'));
    }
    return null;
  };
  const offers = !unsure && !busy;
  const more: MoreItem[] = [
    ...(offers && quote.canRequote && quote.state !== 'expired'
      ? [
          {
            id: 'requote',
            label: t('page.requote'),
            onSelect: () => {
              setAsking('requote');
            },
          },
        ]
      : []),
    // One that ran out is not withdrawn: nobody can accept it any more.
    ...(offers && quote.canWithdraw && quote.state !== 'expired'
      ? [
          {
            id: 'withdraw',
            label: t('page.withdraw'),
            serious: true,
            onSelect: () => {
              setAsking('withdraw');
            },
          },
        ]
      : []),
  ];
  const moreLabel = t('page.more', { number: quote.quoteNo });
  const { pdfFileId } = quote;

  return (
    <Page
      width="detail"
      back={{ href: '/quotes', label: t('list.title') }}
      title={quote.customerName}
      badge={
        <StatusBadge tone={QUOTE_STATE_TONE[quote.state]}>{t(`state.${quote.state}`)}</StatusBadge>
      }
      description={t.rich(quote.createdByName === null ? 'page.aboutNobody' : 'page.about', {
        ...numberAndDay(quote.quoteNo, quote.createdAt),
        company,
        name: quote.createdByName ?? '',
      })}
      primary={primary()}
      secondary={
        pdfFileId === null ? null : (
          <Button
            variant="secondary"
            className={phoneFit}
            pending={pdf.opening}
            onClick={() => {
              pdf.open(pdfFileId);
            }}
          >
            {/* A phone's bar has room for the words of both buttons, not for a picture too. */}
            <QuotesIcon aria-hidden className="max-md:hidden" />
            {t('page.open')}
          </Button>
        )
      }
      more={more.length === 0 ? null : <PageMore label={moreLabel} items={more} />}
    >
      <RecordNotice />
      <FailureMessage failure={pdf.failure} />
      <Standing quote={quote} late={tries >= PDF_POLL_TRIES} mayAccept={mayAccept} />
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-7">
          <Section title={t('page.items')}>
            <LinesWithTotals
              lines={quote.lines}
              totals={quote.totals}
              supplyKind={quote.supplyKind}
              caption={t('page.items')}
              availability={availability}
            />
          </Section>
          {quote.canRequote ? (
            <PaperGaps paper={{ paper: 'quote', entityId: quote.entityId }} />
          ) : null}
          <WhatHappened quote={quote} />
        </div>
        {/* The total comes first for the eye on a phone too. */}
        <aside
          aria-label={t('page.atAGlance')}
          className="flex min-w-0 flex-col gap-6 max-lg:order-first"
        >
          <div className="border-border flex flex-col gap-3 rounded-xl border p-4">
            <p className="flex flex-col">
              <span className="text-text-muted">{t('page.withGst')}</span>
              <span className="text-figure tabular-nums">
                {formatRupees(quote.totals.grandTotal)}
              </span>
            </p>
            <Facts
              items={[
                {
                  id: 'validUntil',
                  label: t('page.validUntil'),
                  value: <Day at={quote.validUntil} />,
                  numeric: true,
                },
                ...(quote.tierName === null
                  ? []
                  : [{ id: 'tier', label: t('page.tier'), value: quote.tierName }]),
                {
                  id: 'scheme',
                  label: t('page.scheme'),
                  value: t(`builder.schemes.${quote.scheme}`),
                },
                { id: 'supply', label: t('page.placeOfSupply'), value: placeOfSupply },
              ]}
            />
          </div>
          <Section title={t('page.customer')}>
            <Link
              href={customerHref(quote.accountId, quote.entityId)}
              className="text-accent-text max-md:min-h-control-phone inline-flex items-center self-start font-medium underline-offset-4 hover:underline"
            >
              {quote.customerName}
            </Link>
            {chatHref === undefined ? null : (
              <Button asChild variant="secondary" size="sm" className="self-start">
                <Link href={chatHref}>
                  <MessagesIcon aria-hidden />
                  {t('page.message')}
                </Link>
              </Button>
            )}
          </Section>
        </aside>
      </div>

      {asking === 'accept' && mayAccept ? (
        <AcceptDialog
          quote={quote}
          limit={acceptLimit}
          closeLabel={common('close')}
          onCancel={close}
          onDone={(accepted) => {
            close();
            setQuote(accepted);
            router.refresh();
            toast.success(orders('accept.done', { number: accepted.orderNo ?? '' }));
          }}
        />
      ) : null}
      {asking === 'send' && quote.canSend ? (
        <SendDialog
          quote={quote}
          closeLabel={common('close')}
          onCancel={close}
          onDone={(sent, channel) => {
            close();
            setQuote(sent);
            router.refresh();
            toast.success(channel === 'whatsapp' ? t('page.sentWhatsApp') : t('page.sent'));
          }}
        />
      ) : null}
      <RequoteQuestion
        quote={quote}
        open={asking === 'requote' && quote.canRequote}
        moreLabel={moreLabel}
        onClose={close}
        onDone={(next) => {
          toast.success(t('page.requoted', { number: next.quoteNo }));
          router.push(quoteHref(next.entityId, next.id));
        }}
      />
      <WithdrawQuestion
        quote={quote}
        open={asking === 'withdraw' && quote.canWithdraw}
        moreLabel={moreLabel}
        onClose={close}
        onDone={(withdrawn) => {
          close();
          setQuote(withdrawn);
          router.refresh();
          toast.success(t('page.withdrawn'));
        }}
      />
    </Page>
  );
}

/** What the quote waits for and who moves it on; or what became of it. */
function Standing({
  quote,
  late,
  mayAccept,
}: {
  quote: QuoteDto;
  late: boolean;
  mayAccept: boolean;
}) {
  const t = useTranslations('quotes.page.band');
  const how = useTranslations('quotes.page.acceptedHow');
  const until = dayValues(quote.validUntil);
  switch (quoteBand(quote, late)) {
    case 'preparing':
      return (
        <div role="status">
          <WaitBand tone="others" title={t('preparing')} detail={t('preparingDetail')} />
        </div>
      );
    case 'late':
      return <WaitBand tone="failed" title={t('late')} detail={t('lateDetail')} />;
    case 'send':
      return <WaitBand tone="you" title={t('toSend')} detail={t.rich('until', until)} />;
    case 'notSent':
      return (
        <WaitBand
          tone="others"
          title={t('notSent')}
          detail={t.rich('until', until)}
          who={t('whoSends')}
        />
      );
    case 'answer':
      return (
        <WaitBand
          tone={mayAccept ? 'you' : 'others'}
          title={t('answer')}
          detail={
            <>
              {t.rich('until', until)}
              {mayAccept ? ` ${t('signed')}` : null}
            </>
          }
          {...(mayAccept ? {} : { who: t('whoRecords') })}
        />
      );
    case 'ranOut':
      return (
        <WaitBand
          tone={quote.canRequote ? 'you' : 'others'}
          title={t.rich('ranOut', until)}
          detail={t('ranOutDetail')}
          {...(quote.canRequote ? {} : { who: t('whoRequotes') })}
        />
      );
    case undefined:
  }
  if (quote.state === 'accepted') {
    return (
      <NoticeBand
        tone="done"
        title={t('accepted')}
        detail={
          <>
            {quote.acceptedVia === null ? null : `${how(quote.acceptedVia)}. `}
            {quote.orderNo === null ? null : t('acceptedOrder', { number: quote.orderNo })}
          </>
        }
      />
    );
  }
  return (
    <NoticeBand
      tone="plain"
      title={t(quote.state === 'superseded' ? 'superseded' : 'withdrawn')}
      detail={
        quote.state === 'superseded'
          ? t('supersededBy', { number: quote.supersededByNo ?? '' })
          : (quote.withdrawnReason ?? t('withdrawnFor', { number: quote.withdrawnForNo ?? '' }))
      }
    />
  );
}

/** The quote's own dates in words, the newest first. */
function WhatHappened({ quote }: { quote: QuoteDto }) {
  const t = useTranslations('quotes.page.happened');
  const how = useTranslations('quotes.page.acceptedHow');
  const to = (id: string | null, number: string | null) =>
    id === null ? null : (
      <Link
        href={quoteHref(quote.entityId, id)}
        className="text-accent-text tabular-nums underline underline-offset-4"
      >
        {number}
      </Link>
    );
  const text = (what: ReturnType<typeof quoteEvents>[number]['what']): ReactNode => {
    switch (what) {
      case 'made':
        return (
          <>
            {quote.createdByName === null ? t('made') : t('madeBy', { name: quote.createdByName })}
            {quote.supersedesId === null ? null : (
              <>
                {' '}
                {t('inPlaceOf')} {to(quote.supersedesId, quote.supersedesNo)}
              </>
            )}
          </>
        );
      case 'accepted':
        return quote.acceptedVia === null
          ? t('accepted')
          : t('acceptedHow', { how: how(quote.acceptedVia) });
      case 'superseded':
        return (
          <>
            {t('superseded')} {to(quote.supersededById, quote.supersededByNo)}
          </>
        );
      case 'withdrawnFor':
        return (
          <>
            {t('withdrawnFor')} {to(quote.withdrawnForId, quote.withdrawnForNo)}
          </>
        );
      case 'withdrawn':
        return quote.withdrawnReason === null
          ? t('withdrawn')
          : t('withdrawnBecause', { reason: quote.withdrawnReason });
      case 'sent':
      case 'ranOut':
        return t(what);
    }
  };
  return (
    <Happened
      title={t('title')}
      events={quoteEvents(quote).map(({ what, at }) => ({ key: what, at, text: text(what) }))}
    />
  );
}

interface QuestionOf {
  quote: QuoteDto;
  open: boolean;
  /** The menu the question was asked from, which takes the focus back. */
  moreLabel: string;
  onClose: () => void;
  onDone: (quote: QuoteDto) => void;
}

/** Quoting again keeps this quote as replaced and prices the same items as they stand today. */
function RequoteQuestion({ quote, open, moreLabel, onClose, onDone }: QuestionOf) {
  const t = useTranslations('quotes.page');
  const { run, pending, failure } = useRecordCommand(requoteQuote, {
    onUnsure: onClose,
    // A quote again is a document of its own: a page loaded anew opens it and makes no second one.
    place: `requote:${quote.id}`,
    onEarlier: onDone,
  });
  const refusal = useRefusal(failure);
  return (
    <Question
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t('requoteTitle', { number: quote.quoteNo })}
      detail={t('requoteIntro')}
      confirmLabel={t('requote')}
      keepLabel={t('keepQuote')}
      pending={pending}
      error={refusal}
      onConfirm={() => {
        run({ entityId: quote.entityId, quoteId: quote.id }, onDone);
      }}
      returnFocusTo={moreButton(moreLabel)}
      failed={t('questionFailed')}
    />
  );
}

/** A withdrawn quote can no longer be sent or accepted, so it asks why. */
function WithdrawQuestion({ quote, open, moreLabel, onClose, onDone }: QuestionOf) {
  const t = useTranslations('quotes.page');
  const { run, pending, failure } = useRecordCommand(withdrawQuote, { onUnsure: onClose });
  const refusal = useRefusal(failure);
  return (
    <Question
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      title={t('withdrawTitle', { number: quote.quoteNo })}
      detail={t('withdrawIntro')}
      confirmLabel={t('submitWithdraw')}
      keepLabel={t('keepQuote')}
      serious
      pending={pending}
      error={refusal}
      reason={{
        label: t('withdrawReason'),
        required: true,
        maxLength: 300,
        missingText: t('withdrawReasonMissing'),
      }}
      onConfirm={(reason) => {
        run({ entityId: quote.entityId, quoteId: quote.id, reason }, onDone);
      }}
      returnFocusTo={moreButton(moreLabel)}
      failed={t('questionFailed')}
    />
  );
}
