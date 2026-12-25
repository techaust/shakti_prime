'use client';

import type {
  AsReadChange,
  PriceAsRead,
  PriceSheetCountsDto,
  PriceSheetDto,
  PriceSheetRowDto,
  ReadPriceSheetInput,
} from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readPriceSheet, setPrice } from '../../actions/pricing';
import { useSayError } from '../../i18n/use-error-words';
import { formatRupees } from '../../screens/format';
import { readTypedPrice } from '../../screens/typed-price';
import { mayBeSaved, settle } from '../screens/settle';
import { leaveIfSignedOut } from '../screens/use-command';

/** One box of the list, from the first letter typed in it until it is put back. */
export interface TypedBox {
  typed: string;
  state: 'typing' | 'saving' | 'checking' | 'saved' | 'wrong' | 'failed' | 'emptied';
  /** Why it is not saved, from the catalogue. */
  why?: string;
  /**
   * It would go over a price the person was told of, at this moment (`performance.now()`): only
   * their next press sends it, once they can have read that (`answers()`).
   */
  asks?: number;
}

/** Who took the draft from under the typing, and when: approved, or withdrawn with neither. */
export interface NoLongerDraft {
  approvedByName: string | null;
  approvedAt: string | null;
}

type Asked = Pick<ReadPriceSheetInput, 'q' | 'category'>;
const sameSearch = (a: Asked, b: Asked) => a.q === b.q && a.category === b.category;

const SAVED_SHOWN_MS = 4000;
/** How long the saving rests before the run of saved prices is read out once. */
const RUN_ENDS_MS = 1200;

/** Whether nobody can have read yet what this box was told of: for its first second. */
const isUnread = (box: TypedBox | undefined) =>
  box?.asks !== undefined && performance.now() - box.asks < 1000;

/**
 * Whether an Enter in this box is meant for what it says now. One held down is not, nor is the
 * second of two in a row, which would write over a price that its person never read.
 */
export const answers = (box: TypedBox | undefined, enter: { repeat: boolean }) =>
  !enter.repeat && !isUnread(box);

/** A box whose answer is awaited. */
const isOnTheWay = (box: TypedBox | undefined) =>
  box?.state === 'saving' || box?.state === 'checking';

/** A box that holds what nobody knows to be saved: leaving would lose it. */
const isUnsaved = (box: TypedBox) => box.state !== 'saved' && box.state !== 'emptied';

/**
 * The prices typed down on one draft list. Each box is saved by itself, as `pricing.price.set` with
 * a key of its own, so a refused or lost one keeps what was typed while the others stand; after each
 * the row and the counts come from the server, which alone works out the change.
 *
 * An answer that never came leaves it open whether the price was saved. Until the row has been read
 * again nothing is said of it, whatever is typed next is sent, and Escape puts back what was read.
 *
 * Each price goes with the one that stood beside its box as the typing began, or as the person was
 * told since: one that a colleague set meanwhile is said, and written over only by the next press.
 * What is typed on in the moment it was told takes the words away unread, so it is told again.
 */
export function useTypedPrices({
  priceListId,
  counts: firstCounts,
  asked,
  onNoLongerDraft,
}: {
  priceListId: string;
  counts: PriceSheetCountsDto | null;
  /** What the counts were read for: the search and the kind. */
  asked: Asked;
  /** The list was approved or withdrawn meanwhile: the page is out of date. */
  onNoLongerDraft: () => void;
}) {
  const sayError = useSayError();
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
  const [closed, setClosed] = useState<NoLongerDraft | undefined>();
  const [said, setSaid] = useState('');
  const run = useRef<{ saved: number; ends: ReturnType<typeof setTimeout> | undefined }>({
    saved: 0,
    ends: undefined,
  });
  // For a row, the last price sent whose answer never came, and the key it went with. The same
  // price again goes with that key, so that it is saved once; another price drops it.
  const unknown = useRef(new Map<string, { price: string; key: string; seen: PriceAsRead }>());
  /** For a row with a box, the price of it that the person last read here; null for none. */
  const known = useRef(new Map<string, string | null>());
  /** For a box that asks, the price its person had read before they were told of another. */
  const beforeTold = useRef(new Map<string, string | null>());
  /** The saves on their way, a row's one after another, so that the last typed is the last saved. */
  const onTheWay = useRef(new Map<string, Promise<void>>());
  /** The boxes as they are now, which an answer that comes later asks; only `change()` writes it. */
  const latest = useRef(boxes);
  /** The search the page shows now, which may be another than when a price was sent. */
  const search = useRef(asked);
  useEffect(() => {
    search.current = asked;
  }, [asked]);
  const here = useRef(true);
  const ended = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const change = useCallback((id: string, next: TypedBox | undefined) => {
    const others = Object.entries(latest.current).filter(([other]) => other !== id);
    latest.current = Object.fromEntries(next === undefined ? others : [...others, [id, next]]);
    // The box shows the row's price again, which is read there.
    if (next === undefined) known.current.delete(id);
    setBoxes(latest.current);
  }, []);

  const type = useCallback(
    (row: PriceSheetRowDto, typed: string) => {
      setRows((all) => (all[row.id] === undefined ? { ...all, [row.id]: row } : all));
      const read = beforeTold.current.get(row.id);
      if (read !== undefined && isUnread(latest.current[row.id])) known.current.set(row.id, read);
      if (!known.current.has(row.id)) known.current.set(row.id, row.price);
      change(row.id, { typed, state: 'typing' });
    },
    [change],
  );

  const announce = useCallback(() => {
    run.current.saved += 1;
    clearTimeout(run.current.ends);
    run.current.ends = setTimeout(() => {
      if (here.current) setSaid(t('savedRun', { count: run.current.saved }));
      run.current.saved = 0;
    }, RUN_ENDS_MS);
  }, [t]);

  /** Reads one row as the database holds it, with the counts, and whether the list is a draft yet. */
  const readRow = useCallback(
    async (id: string) => {
      const read = (within: Asked) =>
        settle(() => readPriceSheet({ priceListId, ...within, view: 'all', rowId: id, limit: 1 }));
      let within = search.current;
      let answer = await read(within);
      // The counts are of a search the page has left: they are asked again for the one it shows.
      while (answer.ok && !sameSearch(within, search.current)) {
        within = search.current;
        answer = await read(within);
      }
      if (!answer.ok) return { ...answer, price: undefined };
      const { list, approvedByName, counts: now, items }: PriceSheetDto = answer.data;
      const [fresh] = items;
      if (fresh !== undefined) setRows((all) => ({ ...all, [id]: fresh }));
      if (now !== null) setCounts(now);
      if (list.state !== 'draft' && !ended.current) {
        ended.current = true;
        setClosed({ approvedByName, approvedAt: list.approvedAt });
        onNoLongerDraft();
      }
      return { ok: true as const, price: fresh?.price };
    },
    [onNoLongerDraft, priceListId],
  );

  /** What became of the price read here: who set another, where that is told, and which. */
  const meanwhile = useCallback(
    (was: string | null, now: string, by: AsReadChange['by'] = null) => {
      const prices = { was: was === null ? 'none' : formatRupees(was), now: formatRupees(now) };
      if (by?.kind === 'person') return t('meanwhile.by', { ...prices, who: by.name });
      return t(by?.kind === 'self' ? 'meanwhile.self' : 'meanwhile.someone', prices);
    },
    [t],
  );

  /** Sends one price and says what came of it, once that is known. */
  const send = useCallback(
    async (row: PriceSheetRowDto, typed: string, price: string) => {
      // Something else was typed in the box meanwhile: that is what it holds now.
      const overtaken = () => latest.current[row.id]?.typed !== typed;
      const say = (state: 'saved' | 'failed', why?: string, asks = false) => {
        if (!overtaken()) {
          const box: TypedBox = {
            typed,
            state,
            ...(asks ? { asks: performance.now() } : {}),
            ...(why === undefined ? {} : { why }),
          };
          change(row.id, box);
          if (state === 'saved') {
            setTimeout(() => {
              if (here.current && latest.current[row.id] === box) change(row.id, undefined);
            }, SAVED_SHOWN_MS);
          }
        }
        if (state === 'saved') announce();
      };

      const notSaved = (why: string, asks = false) => {
        if (here.current) say('failed', why, asks);
        else toast.error(t('lost', { name: row.name, why }));
      };
      /** Another price stands there: it is said, and the next press is held to it. */
      const another = (was: string | null, now: string, by?: AsReadChange['by']) => {
        // Typed over meanwhile, the box tells nothing of it: its next save is asked about anew.
        if (!overtaken()) {
          beforeTold.current.set(row.id, known.current.get(row.id) ?? null);
          known.current.set(row.id, now);
        }
        const words = meanwhile(was, now, by);
        notSaved(here.current ? `${words} ${t('meanwhile.yours')}` : words, true);
      };

      const before = unknown.current.get(row.id);
      const again = before?.price === price;
      // Whether the lost price is the one there now has to be known before another goes over it.
      if (before !== undefined && !again && (await readRow(row.id)).price === before.price) {
        known.current.set(row.id, before.price);
      }
      const seen: PriceAsRead = again
        ? before.seen
        : { state: 'draft', price: known.current.get(row.id) ?? null };
      const key = again ? before.key : crypto.randomUUID();
      // Unknown from the moment it leaves until its answer is here.
      unknown.current.set(row.id, { price, key, seen });
      const target = row.kind === 'item' ? { itemId: row.id } : { kitId: row.id };
      const answer = await settle(() => setPrice({ priceListId, ...target, price, seen }, key));
      if (!answer.ok) leaveIfSignedOut(answer.error);
      const lost = !answer.ok && mayBeSaved(answer);
      if (!lost) unknown.current.delete(row.id);
      if (answer.ok) known.current.set(row.id, price);

      // A first answer says itself what stands there now; a repeated one only what did.
      if (answer.ok && !again) {
        setRows((all) => ({
          ...all,
          [row.id]: { ...row, price: answer.data.price, change: null },
        }));
        say('saved');
        await readRow(row.id);
        return;
      }
      if (!answer.ok && !lost) {
        const { asRead } = answer;
        const told = asRead?.changed.includes('price') ? asRead.now.price : undefined;
        if (typeof told !== 'string') notSaved(sayError(answer.error, answer.reference));
        else if (told === price) {
          known.current.set(row.id, price);
          say('saved');
        } else another(seen.price, told, asRead?.by);
        await readRow(row.id);
        return;
      }
      const now = await readRow(row.id);
      if (now.price === price) {
        unknown.current.delete(row.id);
        known.current.set(row.id, price);
        say('saved');
      } else if (answer.ok && typeof now.price === 'string') {
        another(price, now.price);
      } else if (now.ok || here.current) {
        const failed = answer.ok ? now : answer;
        notSaved(failed.ok ? sayError('conflict') : sayError(failed.error, failed.reference));
      } else {
        toast.error(t('unsure', { name: row.name }));
      }
    },
    [announce, change, meanwhile, priceListId, readRow, sayError, t],
  );

  /** Runs one thing after another on a row, and keeps it in `onTheWay` until it is done. */
  const inTurn = useCallback(async (id: string, work: () => Promise<void>) => {
    const before = onTheWay.current.get(id);
    const mine = (async () => {
      await before;
      await work();
    })();
    onTheWay.current.set(id, mine);
    await mine;
    if (onTheWay.current.get(id) === mine) onTheWay.current.delete(id);
  }, []);

  /** Gives a box back what the database holds, asking it first when that is not known. */
  const putBack = useCallback(
    async (id: string) => {
      const box = latest.current[id];
      if (box === undefined || box.state === 'saving' || box.state === 'checking') return;
      if (!unknown.current.has(id)) {
        change(id, undefined);
        return;
      }
      const checking: TypedBox = { typed: box.typed, state: 'checking' };
      change(id, checking);
      await inTurn(id, async () => {
        const now = await readRow(id);
        if (latest.current[id] !== checking) return;
        change(
          id,
          now.ok
            ? undefined
            : { typed: box.typed, state: 'failed', why: sayError(now.error, now.reference) },
        );
      });
    },
    [change, inTurn, readRow, sayError],
  );

  /** Saves what is typed in a row's box, if it is a price and another than the one there. */
  const save = useCallback(
    async (row: PriceSheetRowDto) => {
      const box = latest.current[row.id];
      if (box === undefined || ['saving', 'checking', 'saved'].includes(box.state)) return;
      if (box.state === 'emptied') {
        change(row.id, undefined);
        return;
      }
      const { typed } = box;
      const inDoubt = unknown.current.has(row.id);
      // What the page took for the price there may be another by now, so any price is sent.
      const read = readTypedPrice(typed, inDoubt ? null : row.price);
      if (read.do === 'nothing') {
        await putBack(row.id);
        return;
      }
      if (read.do !== 'save') {
        change(row.id, { typed: read.do === 'emptied' ? '' : typed, state: read.do });
        return;
      }
      const { price } = read;
      const sent: TypedBox = { typed, state: 'saving' };
      change(row.id, sent);
      setSaid('');
      await inTurn(row.id, async () => {
        // Typed over while it waited for the one before it: the later price goes instead.
        if (latest.current[row.id] === sent) await send(row, typed, price);
      });
    },
    [change, inTurn, putBack, send],
  );

  /** Leaving a box saves it, but never over a price its person was just told of. */
  const leave = useCallback(
    async (row: PriceSheetRowDto) => {
      if (latest.current[row.id]?.asks === undefined) await save(row);
    },
    [save],
  );

  /** The rows as another view of the list reads them now, but for those still being typed on. */
  const forgetRows = useCallback(() => {
    setRows((all) => {
      const kept = Object.entries(all).filter(([id]) => latest.current[id] !== undefined);
      return kept.length === Object.keys(all).length ? all : Object.fromEntries(kept);
    });
  }, []);

  /** Waits for what is on its way, then says whether everything typed is saved. */
  const allSaved = useCallback(async () => {
    while (onTheWay.current.size > 0) await Promise.all(onTheWay.current.values());
    return !Object.values(latest.current).some(isUnsaved);
  }, []);

  const unsaved = Object.entries(boxes)
    .filter(([, box]) => isUnsaved(box))
    .map(([id]) => id);
  return {
    boxes,
    rows,
    counts,
    said,
    closed,
    /** What nobody can save any more, once the list is no longer a draft. */
    notSaved:
      closed === undefined
        ? []
        : unsaved.flatMap((id) => {
            const row = rows[id];
            return row === undefined ? [] : [{ id, name: row.name, typed: boxes[id]?.typed ?? '' }];
          }),
    unsaved: closed === undefined ? unsaved : [],
    /** Nothing has failed or waits to be entered: what is unsaved is being saved. */
    onlyOnTheWay: unsaved.every((id) => isOnTheWay(boxes[id])),
    type,
    save,
    leave,
    putBack,
    forgetRows,
    allSaved,
  };
}

export type TypedPrices = ReturnType<typeof useTypedPrices>;
