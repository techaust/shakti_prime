'use client';

import type {
  ItemDto,
  StockCountBinDto,
  StockCountSheetDto,
  StockCountSheetRowDto,
} from '@shakti/contracts';
import { Button, EmptyState, Field, Input, Select, StatusBadge, toast } from '@shakti/ui';
import { AddIcon, DoneIcon, PhotoIcon, SendIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { recordStockCount, submitStockCount } from '../../../actions/stock-counts';
import { CameraDialog, useScannedCodes } from '../../../screens/scan/scan-field';
import { newSerialResolver } from '../../../screens/scan/scan-state';
import {
  countedQtyFromTyped,
  countHref,
  countReviewHref,
  type CountBin,
} from '../../../screens/stock-counts';
import { useCatalogueText } from '../../catalogue/use-spec-text';
import { FailureMessage, FailureWords, useFieldFailure } from '../../screens/failure';
import { useCommand } from '../../screens/use-command';
import { Page } from '../../shell/page';
import { SerialEntry, WorkCard, WorkLines, WorkProgress } from '../bin-work';
import { CountFailure, CountMore } from './count-tasks';

const UnlistedItemDialog = dynamic(() =>
  import('./unlisted-item-dialog').then((m) => m.UnlistedItemDialog),
);

/** An item in a bin as the counter counts it: one of the sheet, or one found where none was listed. */
type Row = StockCountSheetRowDto;

const keyOf = (row: Pick<Row, 'binId' | 'itemId'>) => `${row.binId}/${row.itemId}`;
const COUNT_FORM = 'count-form';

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
}) {
  const t = useTranslations('inventory.counts.sheet');
  const list = useTranslations('inventory.counts');
  const catalogue = useCatalogueText();
  const router = useRouter();
  const { count, rows, progress } = sheet;
  const [chosen, setChosen] = useState<Row | undefined>();
  const [adding, setAdding] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const submit = useCommand(submitStockCount);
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
      : t('youEntered', { qty: catalogue.quantity(row.unit, Number(row.countedQty ?? '0')) });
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
      {live ? null : (
        <NoticeBand
          tone={count.state === 'cancelled' ? 'plain' : 'done'}
          title={t(
            `ended.${count.state === 'cancelled' || count.state === 'posted' ? count.state : 'sent'}`,
          )}
          {...(count.cancelReason === null ? {} : { detail: count.cancelReason })}
        />
      )}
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
                  aria-label={t('change', { name: line.name, bin: line.bin ?? '' })}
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
      <Question
        open={sending}
        onOpenChange={setSending}
        title={t('sendTitle', { hub: count.hubName })}
        detail={t('sendDetail')}
        confirmLabel={t('submit')}
        keepLabel={t('sendKeep')}
        pending={submit.pending}
        {...(submit.failure === undefined
          ? {}
          : { error: <FailureWords failure={submit.failure} /> })}
        failed={t('sendFailed')}
        onConfirm={() => {
          submit.run({ entityId: count.entityId, countId: count.id }, () => {
            toast.success(t('submitted'));
            setSending(false);
            router.refresh();
          });
        }}
      />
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

interface CountFormProps {
  entityId: number;
  countId: string;
  row: Row;
  /** The page's own button shows that it is saving. */
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}

/** Saves what was counted of one item in one bin. What was typed stays when it fails. */
function useSaveCount({ entityId, countId, row, onPending, onSaved }: CountFormProps) {
  const t = useTranslations('inventory.counts.sheet');
  const record = useCommand(recordStockCount, keyOf(row));
  const { fieldError, formFailure } = useFieldFailure(record.failure, ['qty', 'serialNos']);
  useEffect(() => {
    onPending(record.pending);
  }, [onPending, record.pending]);
  return {
    fieldError,
    formFailure,
    save: (what: { qty: string } | { serialNos: readonly string[] }) => {
      if (record.pending) return;
      record.run({ entityId, countId, binId: row.binId, itemId: row.itemId, ...what }, () => {
        onPending(false);
        toast.success(t('saved', { item: row.itemName }));
        onSaved();
      });
    },
  };
}

/** How much of the item is in the bin, typed. */
function QuantityCount(props: CountFormProps) {
  const t = useTranslations('inventory.counts.sheet');
  const catalogue = useCatalogueText();
  const { row } = props;
  const { save, fieldError, formFailure } = useSaveCount(props);
  const [typed, setTyped] = useState(row.countedQty === null ? '' : String(Number(row.countedQty)));
  const [wrong, setWrong] = useState(false);
  return (
    <form
      id={COUNT_FORM}
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e: SyntheticEvent) => {
        e.preventDefault();
        const qty = countedQtyFromTyped(typed);
        setWrong(qty === undefined);
        if (qty !== undefined) save({ qty });
      }}
    >
      <Field
        id="count-qty"
        label={t('qty', { unit: row.unit })}
        helper={t('qtyHelper')}
        error={wrong ? t('qtyInvalid') : fieldError('qty')}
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
      <FailureMessage failure={formFailure} />
    </form>
  );
}

/** The serial numbers found in the bin, by the camera, a handheld scanner or typed. */
function SerialCount({ onRemoved, ...props }: CountFormProps & { onRemoved: () => void }) {
  const t = useTranslations('inventory.counts.sheet');
  const { row } = props;
  const { save, fieldError, formFailure } = useSaveCount(props);
  const [codes, setCodes] = useState<string[]>([...(row.serialNos ?? [])]);
  const [camera, setCamera] = useState(false);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const scan = useScannedCodes({
    codes,
    onCodesChange: setCodes,
    resolve: newSerialResolver(row.serialPattern),
  });
  return (
    <>
      <SerialEntry
        id="count-serial"
        codes={codes}
        scan={scan}
        error={fieldError('serialNos')}
        onRemoved={(left) => {
          setCodes(left);
          onRemoved();
        }}
      >
        <div>
          <Button
            ref={cameraButton}
            variant="secondary"
            onClick={() => {
              setCamera(true);
            }}
          >
            <PhotoIcon aria-hidden />
            {t('scan')}
          </Button>
        </div>
      </SerialEntry>
      <form
        id={COUNT_FORM}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save({ serialNos: codes });
        }}
      >
        <p className="text-text-muted">{t('serialsSoFar', { count: codes.length })}</p>
        <FailureMessage failure={formFailure} />
      </form>
      {camera ? (
        <CameraDialog
          returnFocusTo={() => [cameraButton.current]}
          onClose={() => {
            setCamera(false);
          }}
          onCode={(code) => void scan.take(code)}
        />
      ) : null}
    </>
  );
}
