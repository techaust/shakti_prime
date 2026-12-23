'use client';

import { Button, Field, Input } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { HeldNotice } from '@shakti/ui/held-notice';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { join, roomForButtons } from '@shakti/ui/join';
import { ListBeside } from '@shakti/ui/list-beside';
import { PlainTable, type ColumnSort } from '@shakti/ui/plain-table';
import { Question } from '@shakti/ui/question';
import { SuggestBox, type SuggestWords } from '@shakti/ui/suggest-box';
import { useEffect, useRef, useState } from 'react';
import type { DesignCopy } from './component-gallery';
import { Shelf } from './shelf';

/** The words of the parts drawn here, and those the server's half of the preview shares. */
export type AskingCopy = DesignCopy['controls'] &
  Pick<DesignCopy['parts'], 'beside' | 'besideRow' | 'fact'>;

const CALLERS = [
  { id: 'north', name: 'callerNorth', late: 4, done: 61 },
  { id: 'south', name: 'callerSouth', late: 0, done: 74 },
  { id: 'dealers', name: 'callerDealers', late: 9, done: 38 },
] as const;
type CallerColumn = 'name' | 'late';

/** A table that a person sorts, held here as a page with few rows would hold it. */
export function SortedTable({ copy }: { copy: AskingCopy }) {
  const [sort, setSort] = useState<{ by: CallerColumn; order: 'asc' | 'desc' }>({
    by: 'late',
    order: 'desc',
  });
  const rows = CALLERS.map((caller) => ({ ...caller, name: copy[caller.name] })).sort(
    (a, b) =>
      (sort.order === 'asc' ? 1 : -1) *
      (sort.by === 'late' ? a.late - b.late : a.name.localeCompare(b.name, 'en-IN')),
  );
  const words = {
    name: { asc: copy.sortAz, desc: copy.sortZa },
    late: { asc: copy.sortLeast, desc: copy.sortMost },
  };
  const sortBy = (by: CallerColumn): ColumnSort => {
    const now = sort.by === by ? sort.order : undefined;
    return {
      by: (
        <button
          type="button"
          onClick={() => {
            setSort({ by, order: now === 'desc' ? 'asc' : 'desc' });
          }}
        />
      ),
      ...(now === undefined ? {} : { now: { order: now, text: words[by][now] } }),
    };
  };
  return (
    <PlainTable
      caption={copy.sortCaption}
      sortLabel={copy.sortBy}
      rows={rows}
      rowKey={(row) => row.id}
      columns={[
        { id: 'name', header: copy.caller, cell: (row) => row.name, sort: sortBy('name') },
        {
          id: 'late',
          header: copy.late,
          cell: (row) => row.late,
          align: 'end',
          numeric: true,
          sort: sortBy('late'),
        },
        { id: 'done', header: copy.done, cell: (row) => row.done, align: 'end', numeric: true },
      ]}
    />
  );
}

interface FoundItem {
  id: string;
  name: string;
  code: string;
}

/** Stands for the server: it answers after a moment, slowly to "slow", and fails on "lost". */
function finder(copy: AskingCopy) {
  const items: FoundItem[] = [
    { id: 'pump5', name: copy.itemPump5, code: copy.itemPump5Code },
    { id: 'pump7', name: copy.itemPump7, code: copy.itemPump7Code },
    { id: 'surface', name: copy.itemSurface, code: copy.itemSurfaceCode },
    { id: 'panel', name: copy.itemPanel, code: copy.itemPanelCode },
    { id: 'starter', name: copy.itemStarter, code: copy.itemStarterCode },
    { id: 'set', name: copy.itemSet, code: copy.itemSetCode },
    { id: 'slow', name: copy.itemSlow, code: copy.itemSlowCode },
  ];
  return async (words: string): Promise<FoundItem[]> => {
    const wanted = words.toLowerCase();
    await new Promise((resolve) => setTimeout(resolve, wanted === 'slow' ? 2500 : 150));
    if (wanted === 'lost') throw new Error('The preview fails on this word.');
    return items.filter((item) => `${item.name} ${item.code}`.toLowerCase().includes(wanted));
  };
}

function suggestWords(copy: AskingCopy): SuggestWords {
  return {
    list: copy.findList,
    waiting: copy.findWaiting,
    nothing: copy.findNothing,
    failed: copy.findFailed,
    again: copy.tryAgain,
    found: (count) =>
      count === 1 ? copy.findFoundOne : copy.findFound.replace('{count}', String(count)),
  };
}

const drawnItem = (item: FoundItem) => (
  <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
    <span className="min-w-0 break-words">{item.name}</span>
    <span className="text-text-muted">{item.code}</span>
  </span>
);

function AddItem({ panel, copy }: { panel: string; copy: AskingCopy }) {
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string>();
  return (
    <>
      <Field id={`${panel}-find`} label={copy.find} helper={copy.findHint}>
        <SuggestBox
          text={text}
          onTextChange={setText}
          find={finder(copy)}
          itemKey={(item) => item.id}
          item={drawnItem}
          onChoose={(item) => {
            setText('');
            setAdded(item.name);
          }}
          words={suggestWords(copy)}
        />
      </Field>
      {added === undefined ? null : <p>{copy.found.replace('{item}', added)}</p>}
    </>
  );
}

const HOLD_SECONDS = 10;

/** Stands for `useHeld` of the web app: the press waits here and is never sent anywhere. */
function HeldReply({ copy }: { copy: AskingCopy }) {
  const count = useRef(0);
  // One waits from the start with its clock standing still, so that the preview shows it.
  const [held, setHeld] = useState<{ key: string } | null>({ key: 'first' });
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [sent, setSent] = useState(false);
  const left = useRef(HOLD_SECONDS * 1000);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (endsAt === null) return undefined;
    const timer = setTimeout(() => {
      setHeld(null);
      setEndsAt(null);
      setSent(true);
    }, endsAt - Date.now());
    return () => {
      clearTimeout(timer);
    };
  }, [endsAt]);
  const pause = () => {
    if (endsAt !== null) left.current = Math.max(0, endsAt - Date.now());
    setEndsAt(null);
  };
  const goOn = () => {
    setEndsAt(Date.now() + left.current);
  };
  return (
    <>
      <HeldNotice
        held={held}
        endsAt={endsAt}
        seconds={HOLD_SECONDS}
        pauseProps={{ onPointerEnter: pause, onPointerLeave: goOn, onFocus: pause, onBlur: goOn }}
        text={(seconds) =>
          seconds === 1 ? copy.goesLast : copy.goes.replace('{seconds}', String(seconds))
        }
        hint={copy.goesHint}
        undoLabel={copy.undo}
        onUndo={() => {
          setHeld(null);
          setEndsAt(null);
          button.current?.focus();
        }}
      />
      <div className={join('flex flex-wrap items-center gap-3', roomForButtons)}>
        <Button
          ref={button}
          variant="secondary"
          onClick={() => {
            count.current += 1;
            left.current = HOLD_SECONDS * 1000;
            setSent(false);
            setHeld({ key: String(count.current) });
            goOn();
          }}
        >
          {copy.sendReply}
        </Button>
        <span role="status">{sent ? copy.sent : ''}</span>
      </div>
    </>
  );
}

function AskingOneThing({ copy }: { copy: AskingCopy }) {
  const [asked, setAsked] = useState<'ready' | 'swap' | null>(null);
  const [weight, setWeight] = useState('');
  const [text, setText] = useState('');
  const [item, setItem] = useState<FoundItem | null>(null);
  const close = () => {
    setAsked(null);
  };
  return (
    <div className={join('flex flex-wrap items-center gap-2', roomForButtons)}>
      <Button
        variant="secondary"
        onClick={() => {
          setWeight('');
          setAsked('ready');
        }}
      >
        {copy.ready}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          setText('');
          setItem(null);
          setAsked('swap');
        }}
      >
        {copy.swap}
      </Button>
      <Question
        open={asked === 'ready'}
        onOpenChange={close}
        title={copy.readyAsk}
        detail={copy.readyDetail}
        confirmLabel={copy.ready}
        keepLabel={copy.readyNo}
        field={{
          label: copy.weight,
          helper: copy.weightHint,
          control: (
            <Input
              inputMode="decimal"
              autoComplete="off"
              value={weight}
              onChange={(event) => {
                setWeight(event.target.value);
              }}
            />
          ),
          problem: Number(weight) > 0 ? undefined : copy.weightMissing,
        }}
        reason={{
          label: copy.askWhy,
          required: true,
          maxLength: 200,
          missingText: copy.askWhyMissing,
        }}
        onConfirm={close}
        failed={copy.didNotOpen}
      />
      <Question
        open={asked === 'swap'}
        onOpenChange={close}
        title={copy.swapAsk}
        detail={copy.swapDetail}
        confirmLabel={copy.swap}
        keepLabel={copy.swapNo}
        field={{
          label: copy.swapItem,
          control: (
            <SuggestBox
              text={text}
              onTextChange={(next) => {
                setText(next);
                setItem(null);
              }}
              find={finder(copy)}
              itemKey={(found) => found.id}
              item={drawnItem}
              onChoose={(found) => {
                setText(found.name);
                setItem(found);
              }}
              words={suggestWords(copy)}
            />
          ),
          problem: item === null ? copy.swapMissing : undefined,
        }}
        onConfirm={close}
        failed={copy.didNotOpen}
      />
    </div>
  );
}

const REPLIES = ['chomu', 'bassi', 'ramdev'] as const;

/** The same list as the server draws at a page's width, here with buttons and in half a page. */
function Replies({ copy }: { copy: AskingCopy }) {
  const [open, setOpen] = useState<(typeof REPLIES)[number] | null>(null);
  const words = copy.besideRow;
  return (
    <ListBeside
      listLabel={words.list}
      list={
        <BesideRows label={words.list}>
          {REPLIES.map((id) => (
            <BesideRow key={id} id={id} chosen={id === open}>
              <button
                type="button"
                onClick={() => {
                  setOpen(id);
                }}
              >
                <span className="font-medium">{words[id]}</span>
                <span className="text-text-muted">{words[`${id}Asks`]}</span>
              </button>
            </BesideRow>
          ))}
        </BesideRows>
      }
      chosen={
        open === null
          ? null
          : {
              id: open,
              label: words.label.replace('{village}', words[open]),
              body: (
                <>
                  <h4 className="text-h3">{words[open]}</h4>
                  <p>{words[`${open}Reply`]}</p>
                  <p>{copy.fact.emailValue}</p>
                </>
              ),
            }
      }
      back={
        <button
          type="button"
          onClick={() => {
            setOpen(null);
          }}
        >
          <BackIcon aria-hidden className={ICON_SIZE.inline} />
          {words.back}
        </button>
      }
      nothing={<p className="text-text-muted">{words.nothing}</p>}
    />
  );
}

/** The parts that ask, find, sort and wait, in one theme of the design preview. */
export function AskingParts({ panel, copy }: { panel: string; copy: AskingCopy }) {
  return (
    <>
      <Shelf title={copy.sorting}>
        <SortedTable copy={copy} />
      </Shelf>
      <Shelf title={copy.finding}>
        <AddItem panel={panel} copy={copy} />
      </Shelf>
      <Shelf title={copy.beside}>
        <Replies copy={copy} />
      </Shelf>
      <Shelf title={copy.waiting}>
        <HeldReply copy={copy} />
      </Shelf>
      <Shelf title={copy.needs}>
        <AskingOneThing copy={copy} />
      </Shelf>
    </>
  );
}
