'use client';

import type { PriceSheetCountsDto, PriceSheetRowDto, ReadPriceSheetInput } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readPriceSheet, setPrice } from '../../actions/pricing';
import type { ErrorKey } from '../../i18n/types';
import { readTypedPrice } from '../../screens/typed-price';
import { settle } from '../screens/settle';
import { leaveIfSignedOut } from '../screens/use-command';

/** One box of the list, from the first letter typed in it until it is put back. */
export interface TypedBox {
  typed: string;
  state: 'typing' | 'saving' | 'saved' | 'wrong' | 'failed' | 'emptied';
  /** Why the server refused it, from the catalogue. */
  why?: string;
}

const SAVED_SHOWN_MS = 4000;
/** How long the saving rests before the run of saved prices is read out once. */
const RUN_ENDS_MS = 1200;

/** A box that holds what nobody saved: leaving would lose it. */
const isUnsaved = (box: TypedBox) =>
  box.state === 'typing' || box.state === 'wrong' || box.state === 'failed';

/**
 * The prices typed down on one draft list. Each box is saved by itself, as `pricing.price.set` with
 * a key of its own, so a refused or lost one keeps what was typed while the others stand; after each
 * the row and the counts come from the server, which alone works out the change.
 */
export function useTypedPrices({
  priceListId,
  counts: firstCounts,
  asked,
}: {
  priceListId: string;
  counts: PriceSheetCountsDto | null;
  /** What the counts were read for: the search and the kind. */
  asked: Pick<ReadPriceSheetInput, 'q' | 'category'>;
}) {
  const errors = useTranslations('errors');
  const t = useTranslations('priceMaster.sheet');
  const [boxes, setBoxes] = useState<Readonly<Record<string, TypedBox>>>({});
  /** The rows a price was typed on, as they stand now. */
  const [rows, setRows] = useState<Readonly<Record<string, PriceSheetRowDto>>>({});
  const [counts, setCounts] = useState(firstCounts);
  const [seen, setSeen] = useState(firstCounts);
  if (seen !== firstCounts) {
    setSeen(firstCounts);
    setCounts(firstCounts);
  }
  const [said, setSaid] = useState('');
  const run = useRef<{ saved: number; ends: ReturnType<typeof setTimeout> | undefined }>({
    saved: 0,
    ends: undefined,
  });
  // One key for one price of one row, so that Try again after a lost answer saves it once.
  const keys = useRef(new Map<string, string>());
  const latest = useRef(boxes);
  const here = useRef(true);
  useEffect(() => {
    latest.current = boxes;
  }, [boxes]);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const change = useCallback((id: string, next: TypedBox | undefined) => {
    const others = Object.entries(latest.current).filter(([other]) => other !== id);
    latest.current = Object.fromEntries(next === undefined ? others : [...others, [id, next]]);
    setBoxes(latest.current);
  }, []);

  const type = useCallback(
    (row: PriceSheetRowDto, typed: string) => {
      setRows((all) => (all[row.id] === undefined ? { ...all, [row.id]: row } : all));
      change(row.id, { typed, state: 'typing' });
    },
    [change],
  );

  const announce = useCallback(() => {
    run.current.saved += 1;
    clearTimeout(run.current.ends);
    run.current.ends = setTimeout(() => {
      setSaid(t('savedRun', { count: run.current.saved }));
      run.current.saved = 0;
    }, RUN_ENDS_MS);
  }, [t]);

  /** Saves what is typed in a row's box, if it is a price and another than the one there. */
  const save = useCallback(
    async (row: PriceSheetRowDto) => {
      const box = latest.current[row.id];
      if (box === undefined || box.state === 'saving' || box.state === 'saved') return;
      if (box.state === 'emptied') {
        change(row.id, undefined);
        return;
      }
      const { typed } = box;
      const read = readTypedPrice(typed, row.price);
      if (read.do === 'nothing') {
        change(row.id, undefined);
        return;
      }
      if (read.do !== 'save') {
        change(row.id, { typed: read.do === 'emptied' ? '' : typed, state: read.do });
        return;
      }
      change(row.id, { typed, state: 'saving' });
      setSaid('');
      const { price } = read;
      const about = `${row.id} ${price}`;
      const key = keys.current.get(about) ?? crypto.randomUUID();
      keys.current.set(about, key);
      const target = row.kind === 'item' ? { itemId: row.id } : { kitId: row.id };
      const answer = await settle(() => setPrice({ priceListId, ...target, price }, key));
      // Something else was typed in the box meanwhile: that is what it holds now.
      const overtaken = latest.current[row.id]?.typed !== typed;
      if (!answer.ok) {
        leaveIfSignedOut(answer.error);
        const known: ErrorKey = answer.error;
        const why = errors(errors.has(known) ? known : 'internal');
        if (!here.current) toast.error(t('lost', { name: row.name, why }));
        else if (!overtaken) change(row.id, { typed, state: 'failed', why });
        return;
      }
      keys.current.delete(about);
      setRows((all) => ({ ...all, [row.id]: { ...row, price: answer.data.price, change: null } }));
      if (!overtaken) {
        const saved: TypedBox = { typed, state: 'saved' };
        change(row.id, saved);
        setTimeout(() => {
          if (latest.current[row.id] === saved) change(row.id, undefined);
        }, SAVED_SHOWN_MS);
      }
      announce();
      const now = await settle(() =>
        readPriceSheet({ priceListId, ...asked, view: 'all', rowId: row.id, limit: 1 }),
      );
      const [fresh] = now.ok ? now.data.items : [];
      if (!now.ok || fresh === undefined) return;
      setRows((all) => ({ ...all, [row.id]: fresh }));
      if (now.data.counts !== null) setCounts(now.data.counts);
    },
    [announce, asked, change, errors, priceListId, t],
  );

  const putBack = useCallback(
    (id: string) => {
      if (latest.current[id]?.state !== 'saving') change(id, undefined);
    },
    [change],
  );

  return {
    boxes,
    rows,
    counts,
    said,
    unsaved: Object.entries(boxes)
      .filter(([, box]) => isUnsaved(box))
      .map(([id]) => id),
    type,
    save,
    putBack,
  };
}

export type TypedPrices = ReturnType<typeof useTypedPrices>;
