'use client';

import type { ItemDto, StockCountBinDto, StockCountSheetDto } from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, StatusBadge } from '@shakti/ui';
import { AddIcon, DoneIcon, SendIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  countedQtyFromTyped,
  countHref,
  countReviewHref,
  type CountBin,
} from '../../../screens/stock-counts';
import { partOfPiece } from '../../../screens/whole-pieces';
import { SaveFailure } from '../../screens/save-failure';
import { useCommaWords } from '../../screens/use-comma-words';
import { Page } from '../../shell/page';
import { WorkCard, WorkLines, WorkProgress } from '../bin-work';
import { CountFailure } from './count-tasks';
import { COUNT_FORM, keyOf, useSaveCount, type CountFormProps, type Row } from './use-save-count';

// Most items have no serial numbers, so a sheet of those carries none of the scanning.
const loadSerialCount = () => import('./serial-count').then((m) => m.SerialCount);
const SerialCount = dynamic(loadSerialCount);
const loadSendQuestion = () => import('./send-count-question').then((m) => m.SendCountQuestion);
const SendCountQuestion = dynamic(loadSendQuestion);
// For whoever reviews the count too; nobody needs it to count.
const CountMore = dynamic(() => import('./count-more').then((m) => m.CountMore));
const UnlistedItemDialog = dynamic(() =>
  import('./unlisted-item-dialog').then((m) => m.UnlistedItemDialog),
);

/**
 * The counting screen (`inventory.count.record`, docs/03-roadmap-appendix/phase3.md §7.3): one item in
 * one bin at a time, then the next, with what is counted under it to change. It shows what the counter
 * entered, never what the records expect; a recount shows nothing of the first count. Stock found
 * where none was listed is added by its bin. A large count comes one bin at a time.
 */
export function CountingScreen({
  sheet,
  binChoices,
  shownBin,
  allBins,
  bins,
  canReview,
  ended,
}: {
  /** The count, with the rows of the bin shown (or of every bin). */
  sheet: StockCountSheetDto;
  /** Every bin of the count's sheet, with its items left to count. */
  binChoices: readonly CountBin[];
  /** The bin shown, or null for every bin. */
  shownBin: string | null;
  /** Whether the count is small enough to show every bin at once. */
  allBins: boolean;
  /** The bins of the count's hub a counter may count in, for stock found where none was listed. */
  bins: readonly StockCountBinDto[];
  canReview: boolean;
  /** What became of a count that is no longer counted. */
  ended?: ReactNode;
}) {
  const t = useTranslations('inventory.counts.sheet');
  const list = useTranslations('inventory.counts');
  const router = useRouter();
  const { count, rows, progress } = sheet;
  const [chosen, setChosen] = useState<Row | undefined>();
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const card = useRef<HTMLElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const sendButton = useRef<HTMLButtonElement>(null);

  const live = count.state === 'open' || count.state === 'counting';
  const left = progress.toCount + progress.recountOpen;
  const waiting = rows.filter((row) => row.state !== 'counted');
  const counted = rows.filter((row) => row.state === 'counted');
  const current = live ? (chosen ?? waiting[0]) : undefined;
  const currentKey = current === undefined ? undefined : keyOf(current);

  // The next item takes the keyboard's place once it stands there, never on arriving.
  const shown = useRef(currentKey);
  useEffect(() => {
    if (shown.current === currentKey) return;
    shown.current = currentKey;
    (card.current ?? sendButton.current)?.focus();
  }, [currentKey]);

  // Here before they are needed, with the signal there is now.
  const hasSerials = live && rows.some((row) => row.isSerialTracked);
  useEffect(() => {
    if (hasSerials) loadSerialCount().catch(() => undefined);
  }, [hasSerials]);
  const canSend = left === 0 && count.state === 'counting';
  useEffect(() => {
    if (canSend) loadSendQuestion().catch(() => undefined);
  }, [canSend]);

  const saved = () => {
    setChosen(undefined);
    // The last one of a bin chosen at the top: on to the next bin that has something left.
    const binDone = waiting.every((row) => keyOf(row) === currentKey);
    if (shownBin !== null && binDone) router.push(countHref(count.entityId, count.id));
    router.refresh();
  };
  const enteredText = (row: Row) =>
    row.isSerialTracked
      ? t('youFound', { count: row.serialNos?.length ?? 0 })
      : t('youEntered', { unit: row.unit, count: Number(row.countedQty ?? '0') });
  const howText = (row: Row) =>
    row.state === 'recount'
      ? t('recount')
      : row.isSerialTracked
        ? t('scanEach')
        : t('countIn', { unit: row.unit });

  const primary = !live ? undefined : current !== undefined ? (
    <Button type="submit" form={COUNT_FORM} pending={saving}>
      <DoneIcon aria-hidden />
      {waiting.some((row) => keyOf(row) !== currentKey) || left > rows.length
        ? t('saveNext')
        : t('save')}
    </Button>
  ) : left > 0 ? (
    <Button asChild>
      <Link href={countHref(count.entityId, count.id)}>{t('nextBin')}</Link>
    </Button>
  ) : count.state === 'counting' ? (
    <Button
      ref={sendButton}
      onClick={() => {
        setSending(true);
      }}
    >
      <SendIcon aria-hidden />
      {t('submit')}
    </Button>
  ) : undefined;

  const addUnlisted = (
    <Button
      ref={addButton}
      variant={rows.length === 0 ? 'secondary' : 'ghost'}
      // With large text its words go on in a second line.
      className="max-md:min-h-control-phone min-h-control h-auto max-w-full py-1 whitespace-normal max-md:h-auto"
      onClick={() => {
        setAdding(true);
      }}
    >
      <AddIcon aria-hidden />
      {t('addUnlisted')}
    </Button>
  );

  return (
    <Page
      width="form"
      back={{ href: '/inventory/counts', label: list('title') }}
      title={count.hubName}
      description={
        live
          ? left === 0
            ? t(progress.itemsInBins === 0 ? 'noneListed' : 'allCounted')
            : t('progress', { count: left, all: progress.itemsInBins })
          : t('closed')
      }
      {...(primary === undefined ? {} : { primary })}
      more={
        canReview ? (
          <CountMore
            label={t('more')}
            links={[
              {
                id: 'review',
                label: t('reviewLink'),
                href: countReviewHref(count.entityId, count.id),
              },
            ]}
            cancels={live}
          />
        ) : undefined
      }
    >
      <WorkProgress done={progress.itemsInBins - left} all={progress.itemsInBins} />
      <CountFailure />
      {ended}
      {live && binChoices.length > 1 ? (
        <Field id="count-bin" label={t('chooseBin')}>
          <Select
            value={shownBin ?? ''}
            onChange={(e) => {
              const bin = e.currentTarget.value;
              setChosen(undefined);
              router.push(countHref(count.entityId, count.id, bin === '' ? undefined : bin));
            }}
          >
            {allBins ? <option value="">{t('allBins')}</option> : null}
            {binChoices.map((b) => (
              <option key={b.binId} value={b.binId}>
                {t('binChoice', { bin: b.binCode, count: b.left })}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {current === undefined ? null : (
        <WorkCard
          ref={card}
          bin={current.binCode}
          name={current.itemName}
          about={
            <>
              <p className="text-text-muted">{current.sku}</p>
              {current.state === 'recount' ? (
                <StatusBadge tone="warning">{t('recount')}</StatusBadge>
              ) : (
                <p className="text-text-muted">{t('look')}</p>
              )}
            </>
          }
        >
          {current.isSerialTracked ? (
            <SerialCount
              key={currentKey}
              entityId={count.entityId}
              countId={count.id}
              row={current}
              onPending={setSaving}
              onSaved={saved}
              onRemoved={() => {
                card.current?.focus();
              }}
            />
          ) : (
            <QuantityCount
              key={currentKey}
              entityId={count.entityId}
              countId={count.id}
              row={current}
              onPending={setSaving}
              onSaved={saved}
            />
          )}
        </WorkCard>
      )}
      {live && rows.length === 0 && current === undefined ? (
        <EmptyState
          title={t('empty')}
          message={t('emptyNote')}
          {...(bins.length === 0 ? {} : { action: addUnlisted })}
        />
      ) : live ? (
        <WorkLines
          title={t('next')}
          lines={waiting
            .filter((row) => keyOf(row) !== currentKey)
            .map((row) => ({
              id: keyOf(row),
              bin: row.binCode,
              name: row.itemName,
              detail: howText(row),
            }))}
          onChoose={(id) => {
            setChosen(waiting.find((row) => keyOf(row) === id));
          }}
        >
          {bins.length === 0 ? null : <div>{addUnlisted}</div>}
        </WorkLines>
      ) : null}
      <WorkLines
        title={t('counted')}
        count={counted.length}
        lines={counted.map((row) => ({
          id: keyOf(row),
          bin: row.binCode,
          name: row.itemName,
          detail: enteredText(row),
        }))}
        {...(live
          ? {
              actionOf: (line) => (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('changeOf', { name: line.name, bin: line.bin ?? '' })}
                  onClick={() => {
                    setChosen(counted.find((row) => keyOf(row) === line.id));
                  }}
                >
                  {t('changeButton')}
                </Button>
              ),
            }
          : {})}
      />
      {adding ? (
        <UnlistedItemDialog
          bins={bins}
          bin={shownBin ?? current?.binId ?? bins[0]?.id ?? ''}
          returnFocusTo={() => [card.current, addButton.current]}
          onClose={() => {
            setAdding(false);
          }}
          onChoose={(bin, item) => {
            setAdding(false);
            setChosen(
              rows.find((row) => row.binId === bin.id && row.itemId === item.id) ??
                unlisted(bin, item),
            );
          }}
        />
      ) : null}
      {sending ? (
        <SendCountQuestion
          entityId={count.entityId}
          countId={count.id}
          hubName={count.hubName}
          onClose={() => {
            setSending(false);
          }}
        />
      ) : null}
    </Page>
  );
}

/** An item found in a bin the sheet did not list it in, to be counted like the others. */
const unlisted = (bin: StockCountBinDto, item: ItemDto): Row => ({
  binId: bin.id,
  binCode: bin.code,
  itemId: item.id,
  itemName: item.name,
  sku: item.sku,
  unit: item.unit,
  isSerialTracked: item.isSerialTracked,
  serialPattern: null,
  state: 'to_count',
  countedQty: null,
  serialNos: null,
});

/** How much of the item is in the bin, typed. */
function QuantityCount(props: CountFormProps) {
  const t = useTranslations('inventory.counts.sheet');
  const shelf = useTranslations('inventory.shelf');
  const { row } = props;
  const { save, fieldError, formFailure } = useSaveCount(props);
  const commaWords = useCommaWords();
  const [typed, setTyped] = useState(row.countedQty === null ? '' : String(Number(row.countedQty)));
  const [wrong, setWrong] = useState<'qty' | 'whole'>();
  return (
    <form
      id={COUNT_FORM}
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e: SyntheticEvent) => {
        e.preventDefault();
        const qty = countedQtyFromTyped(typed);
        const problem =
          qty === undefined ? 'qty' : partOfPiece(row.unit, Number(qty)) ? 'whole' : undefined;
        setWrong(problem);
        if (qty !== undefined && problem === undefined) save({ qty });
      }}
    >
      <Field
        id="count-qty"
        label={t('qty', { unit: row.unit })}
        helper={t('qtyHelper')}
        error={
          wrong === undefined
            ? fieldError('qty')
            : wrong === 'whole'
              ? shelf('qtyWhole')
              : (commaWords(typed, partOfPiece(row.unit, 0.5)) ?? t('qtyInvalid'))
        }
      >
        <Input
          value={typed}
          onChange={(e) => {
            setTyped(e.currentTarget.value);
          }}
          inputMode="decimal"
          autoComplete="off"
          maxLength={14}
          enterKeyHint="done"
        />
      </Field>
      <SaveFailure failure={formFailure} />
    </form>
  );
}
