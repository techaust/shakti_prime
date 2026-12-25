'use client';

import type {
  BinDto,
  StockAdjustment,
  StockBalanceRowDto,
  StockItemDto,
  StockMovementRowDto,
} from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import { adjustStock, reverseStock, transferStock } from '../../actions/inventory';
import { resolveScannedCode } from '../../actions/labels';
import { STOCK_ADJUSTMENTS } from '../../screens/contract-values';
import { formatQty, quantityFromTyped } from '../../screens/inventory';
import { partOfPiece } from '../../screens/whole-pieces';
import { ScanField, type AllCodes } from '../../screens/scan/scan-field';
import type { ScanResolution } from '../../screens/scan/scan-state';
import { oneOf } from '../../screens/words';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { SaveFailure } from '../screens/save-failure';
import { formText } from '../screens/form-data';
import { settle } from '../screens/settle';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useHubBins } from './use-hub-bins';
import { useBinKindText } from './use-inventory-text';
import { useSerialFailure } from './use-serial-failure';

/** One save takes this many serial numbers at most. */
const SERIALS_MAX = 100;

/** A hub to choose, from the light list of them. */
export interface HubChoice {
  id: string;
  name: string;
}

/** What a bin holds of the item, for the forms to say. */
export type BinStock = Pick<StockBalanceRowDto, 'hubId' | 'binId' | 'binKind' | 'onHand'>;

const heldIn = (stock: readonly BinStock[], binId: string): number =>
  Number(stock.find((row) => row.binId === binId)?.onHand ?? 0);

function Frame({
  returnFocusTo,
  onClose,
  children,
}: {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

interface StockFormProps {
  entityId: number;
  item: StockItemDto;
  hubs: readonly HubChoice[];
  /** Where the item stands now, the bins with some of it. */
  stock: readonly BinStock[];
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * The hub and bin a form opens on: a bin of the first kind that holds some of the item, else any
 * that does, else the first hub. Goods to move are first those in receiving, which wait for their
 * shelf (W8), and never those of a bin that is empty.
 */
function startPlace(
  hubs: readonly HubChoice[],
  stock: readonly BinStock[],
  first: 'storage' | 'receiving',
) {
  const held = stock.filter(
    (row) => Number(row.onHand) > 0 && hubs.some((hub) => hub.id === row.hubId),
  );
  const place = held.find((row) => row.binKind === first) ?? held[0];
  return { hubId: place?.hubId ?? hubs[0]?.id ?? '', binId: place?.binId ?? '' };
}

function HubField({
  id,
  hubs,
  value,
  onChange,
}: {
  id: string;
  hubs: readonly HubChoice[];
  value: string;
  onChange: (hubId: string) => void;
}) {
  const t = useTranslations('inventory.dialogs');
  return (
    <Field id={id} label={t('hub')}>
      <Select
        value={value}
        onChange={(e) => {
          onChange(e.currentTarget.value);
        }}
      >
        {hubs.map((hub) => (
          <option key={hub.id} value={hub.id}>
            {hub.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** One of the bins of the hub chosen; while they are on their way the box says so. */
function BinField({
  id,
  label,
  helper,
  error,
  bins,
  value,
  onChange,
}: {
  id: string;
  label: string;
  helper?: string;
  error?: ReactNode;
  bins: readonly BinDto[] | undefined;
  value: string;
  onChange: (binId: string) => void;
}) {
  const t = useTranslations('inventory.dialogs');
  const binKind = useBinKindText();
  return (
    <Field id={id} label={label} helper={helper} error={error}>
      <Select
        value={value}
        disabled={bins === undefined}
        onChange={(e) => {
          onChange(e.currentTarget.value);
        }}
      >
        <option value="">{bins === undefined ? t('binsComing') : t('chooseBin')}</option>
        {(bins ?? []).map((bin) => (
          <option key={bin.id} value={bin.id}>
            {t('binOption', { bin: bin.code, kind: binKind(bin.kind) })}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** How much, typed, or the serial numbers of an item whose pieces have them, scanned or typed. */
function useWhat(entityId: number, item: StockItemDto) {
  const [typed, setTyped] = useState('');
  const [serialNos, setSerialNos] = useState<string[]>([]);
  /** A label of ours names its serial; any other code is the maker's number, which saving checks. */
  async function resolve(code: string): Promise<ScanResolution> {
    const answer = await settle(() => resolveScannedCode(code));
    if (!answer.ok) return { verdict: 'unchecked' };
    const found = answer.data;
    if (found.outcome === 'not_ours') return { verdict: 'accepted' };
    if (found.outcome === 'unknown') return { verdict: 'unknown' };
    return found.outcome === 'serial' && found.entityId === entityId && found.itemId === item.id
      ? { verdict: 'known', value: found.serialNo }
      : { verdict: 'wrong_pattern' };
  }
  const tracked = item.isSerialTracked;
  const qty = quantityFromTyped(typed);
  const count = tracked ? serialNos.length : Number(qty ?? 0);
  const [problem, setProblem] = useState<'none' | 'whole'>();
  // A serial number scanned a moment ago may still be on its way to be looked up.
  const all = useRef<AllCodes>(undefined);
  const [looking, setLooking] = useState(false);
  /** What is to be saved; undefined when it cannot be, which the field then says. */
  async function ask(): Promise<{ qty: string } | { serialNos: string[] } | undefined> {
    setProblem(undefined);
    if (!tracked) {
      if (qty !== undefined && !partOfPiece(item.unit, Number(qty))) return { qty };
      setProblem(qty === undefined ? 'none' : 'whole');
      return undefined;
    }
    setLooking(true);
    const codes = all.current === undefined ? serialNos : await all.current();
    setLooking(false);
    // One of them was refused meanwhile: the field says which.
    if (codes === undefined) return undefined;
    if (codes.length > 0) return { serialNos: [...codes] };
    setProblem('none');
    return undefined;
  }
  return {
    typed,
    setTyped,
    serialNos,
    setSerialNos,
    resolve,
    ask,
    looking,
    onLooking: (next: AllCodes) => {
      all.current = next;
    },
    problem,
    count,
  };
}

function WhatField({
  id,
  item,
  what,
  error,
}: {
  id: string;
  item: StockItemDto;
  what: ReturnType<typeof useWhat>;
  /** What the server said of it. */
  error: ReactNode;
}) {
  const t = useTranslations('inventory.dialogs');
  const shelf = useTranslations('inventory.shelf');
  const commaWords = useCommaWords();
  const wrong =
    what.problem === undefined
      ? error
      : what.problem === 'whole'
        ? shelf('qtyWhole')
        : item.isSerialTracked
          ? t('serialsInvalid')
          : (commaWords(what.typed, partOfPiece(item.unit, 0.5)) ?? t('qtyInvalid'));
  return item.isSerialTracked ? (
    <ScanField
      id={`${id}-serials`}
      label={t('serials')}
      helper={t('serialsHelper')}
      codes={what.serialNos}
      onCodesChange={what.setSerialNos}
      resolve={what.resolve}
      expected={SERIALS_MAX}
      onLooking={what.onLooking}
      error={wrong}
    />
  ) : (
    <Field id={`${id}-qty`} label={t('qty')} helper={t('qtyHelper')} error={wrong}>
      <Input
        value={what.typed}
        onChange={(e) => {
          what.setTyped(e.currentTarget.value);
        }}
        inputMode="decimal"
        autoComplete="off"
        maxLength={14}
      />
    </Field>
  );
}

/**
 * Adjust stock: a gain, a loss or damage in one bin, with why. It opens on a bin that holds the
 * item, says what that bin holds now and what it will hold, and records the change, never a new
 * total: a total read a minute ago would undo another person's movement.
 */
export function AdjustDialog({
  entityId,
  item,
  hubs,
  stock,
  returnFocusTo,
  onClose,
  onSaved,
}: StockFormProps) {
  const t = useTranslations('inventory.dialogs');
  const common = useTranslations('common');
  const { quantity } = useCatalogueText();
  const [place, setPlace] = useState(() => startPlace(hubs, stock, 'storage'));
  const { bins, failure: binsFailure } = useHubBins(place.hubId);
  const [adjustment, setAdjustment] = useState<StockAdjustment>('gain');
  const what = useWhat(entityId, item);
  const { run, pending, failure } = useCommand(adjustStock);
  const { fieldError, formFailure } = useFieldFailure(useSerialFailure(failure), [
    'qty',
    'serialNos',
    'note',
  ]);
  const [problem, setProblem] = useState<'note' | 'bin' | undefined>();
  const now = heldIn(stock, place.binId);
  const after = adjustment === 'gain' ? now + what.count : now - what.count;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || what.looking) return;
    void save(formText(new FormData(e.currentTarget), 'note'));
  }

  async function save(note: string) {
    setProblem(undefined);
    if (place.binId === '') {
      setProblem('bin');
      return;
    }
    const asked = await what.ask();
    if (asked === undefined) return;
    if (note.length < 3 || note.length > 300) {
      setProblem('note');
      return;
    }
    run({ entityId, itemId: item.id, binId: place.binId, adjustment, note, ...asked }, () => {
      toast.success(t('adjusted'));
      onSaved();
    });
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('adjustTitle', { name: item.name })}</DialogTitle>
          <DialogDescription>{t('adjustIntro')}</DialogDescription>
        </DialogHeader>
        <HubField
          id="stock-adjust-hub"
          hubs={hubs}
          value={place.hubId}
          onChange={(hubId) => {
            setPlace({
              hubId,
              binId: stock.find((row) => row.hubId === hubId)?.binId ?? '',
            });
          }}
        />
        <BinField
          id="stock-adjust-bin"
          label={t('bin')}
          {...(place.binId === ''
            ? {}
            : { helper: t('binHolds', { qty: quantity(item.unit, now) }) })}
          error={problem === 'bin' ? t('binMissing') : undefined}
          bins={bins}
          value={place.binId}
          onChange={(binId) => {
            setPlace((p) => ({ ...p, binId }));
          }}
        />
        <Field id="stock-adjustment" label={t('adjustment')}>
          <Select
            value={adjustment}
            onChange={(e) => {
              const next = e.currentTarget.value;
              if (oneOf(STOCK_ADJUSTMENTS, next)) setAdjustment(next);
            }}
          >
            {STOCK_ADJUSTMENTS.map((a) => (
              <option key={a} value={a}>
                {t(`adjustments.${a}`)}
              </option>
            ))}
          </Select>
        </Field>
        <WhatField
          id="stock-adjust"
          item={item}
          what={what}
          error={fieldError('qty') ?? fieldError('serialNos')}
        />
        <p role="status" className="text-text-muted text-body-dense empty:hidden">
          {place.binId === '' || what.count === 0
            ? null
            : after < 0
              ? t('tooFew', { qty: quantity(item.unit, now) })
              : t('willHold', { qty: quantity(item.unit, after) })}
        </p>
        <Field
          id="stock-adjust-note"
          label={t('note')}
          helper={t('noteHelper')}
          error={problem === 'note' ? t('noteInvalid') : fieldError('note')}
        >
          <Textarea name="note" rows={3} maxLength={300} />
        </Field>
        <SaveFailure failure={formFailure} />
        <FailureMessage failure={binsFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
          <Button type="submit" pending={pending || what.looking}>
            {t('adjustSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

/**
 * Move between bins: from one bin of a hub to another bin of the same hub. It opens on a bin that
 * holds the item and says how much that one holds.
 */
export function MoveDialog({
  entityId,
  item,
  hubs,
  stock,
  returnFocusTo,
  onClose,
  onSaved,
}: StockFormProps) {
  const t = useTranslations('inventory.dialogs');
  const common = useTranslations('common');
  const { quantity } = useCatalogueText();
  const [from, setFrom] = useState(() => startPlace(hubs, stock, 'receiving'));
  const [toBinId, setToBinId] = useState('');
  const { bins, failure: binsFailure } = useHubBins(from.hubId);
  const what = useWhat(entityId, item);
  const { run, pending, failure } = useCommand(transferStock);
  const { fieldError, formFailure } = useFieldFailure(useSerialFailure(failure), [
    'qty',
    'serialNos',
    'toBinId',
  ]);
  const [problem, setProblem] = useState<'from' | 'to' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || what.looking) return;
    void save();
  }

  async function save() {
    setProblem(undefined);
    if (from.binId === '') {
      setProblem('from');
      return;
    }
    if (toBinId === '' || toBinId === from.binId) {
      setProblem('to');
      return;
    }
    const asked = await what.ask();
    if (asked === undefined) return;
    run({ entityId, itemId: item.id, fromBinId: from.binId, toBinId, ...asked }, () => {
      toast.success(t('moved'));
      onSaved();
    });
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('moveTitle', { name: item.name })}</DialogTitle>
          <DialogDescription>{t('moveIntro')}</DialogDescription>
        </DialogHeader>
        <HubField
          id="stock-move-hub"
          hubs={hubs}
          value={from.hubId}
          onChange={(hubId) => {
            const { binId } = startPlace(
              hubs.filter((hub) => hub.id === hubId),
              stock,
              'receiving',
            );
            setFrom({ hubId, binId });
            setToBinId('');
          }}
        />
        <BinField
          id="stock-move-from"
          label={t('fromBin')}
          {...(from.binId === ''
            ? {}
            : { helper: t('binHolds', { qty: quantity(item.unit, heldIn(stock, from.binId)) }) })}
          error={problem === 'from' ? t('binMissing') : undefined}
          bins={bins}
          value={from.binId}
          onChange={(binId) => {
            setFrom((place) => ({ ...place, binId }));
          }}
        />
        <BinField
          id="stock-move-to"
          label={t('toBin')}
          error={
            problem === 'to'
              ? toBinId === ''
                ? t('binMissing')
                : t('sameBin')
              : fieldError('toBinId')
          }
          bins={bins}
          value={toBinId}
          onChange={setToBinId}
        />
        <WhatField
          id="stock-move"
          item={item}
          what={what}
          error={fieldError('qty') ?? fieldError('serialNos')}
        />
        <SaveFailure failure={formFailure} />
        <FailureMessage failure={binsFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
          <Button type="submit" pending={pending || what.looking}>
            {t('moveSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

/** Reverse a movement made in error, with an optional reason. */
export function ReverseDialog({
  entityId,
  movement,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  entityId: number;
  movement: StockMovementRowDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('inventory.dialogs');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(reverseStock);
  const { fieldError, formFailure } = useFieldFailure(failure, ['note']);
  const [problem, setProblem] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const note = formText(new FormData(e.currentTarget), 'note');
    if (note !== '' && (note.length < 3 || note.length > 300)) {
      setProblem(true);
      return;
    }
    setProblem(false);
    run({ entityId, movementId: movement.id, ...(note === '' ? {} : { note }) }, () => {
      toast.success(t('reversed'));
      onSaved();
    });
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>{t('reverseTitle')}</DialogTitle>
          <DialogDescription>
            {t('reverseIntro', { qty: formatQty(movement.qty) })}
          </DialogDescription>
        </DialogHeader>
        <Field
          id="stock-reverse-note"
          label={t('reverseNote')}
          helper={t('noteHelper')}
          error={problem ? t('noteInvalid') : fieldError('note')}
        >
          <Textarea name="note" rows={3} maxLength={300} />
        </Field>
        <SaveFailure failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
          <Button type="submit" variant="danger" pending={pending}>
            {t('reverseSubmit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}
