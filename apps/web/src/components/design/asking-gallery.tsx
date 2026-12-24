'use client';

import { Button, Field, Input } from '@shakti/ui';
import { BesideRow, BesideRows } from '@shakti/ui/beside-row';
import { HeldNotice } from '@shakti/ui/held-notice';
import { BackIcon, ICON_SIZE } from '@shakti/ui/icons';
import { join, roomForButtons } from '@shakti/ui/join';
import { ListBeside } from '@shakti/ui/list-beside';
import { Question } from '@shakti/ui/question';
import { SuggestBox, type SuggestWords } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import { CallersTable, type CallerOrder } from './callers-table';
import { Shelf } from './shelf';

type Words = ReturnType<typeof useTranslations<'design.controls'>>;

/** The table held here, as a page with few rows would hold it: its orders are buttons. */
function SortedTable() {
  const [order, setOrder] = useState<CallerOrder>('late-desc');
  return (
    <CallersTable
      order={order}
      by={(next) => (
        <button
          type="button"
          onClick={() => {
            setOrder(next);
          }}
        />
      )}
    />
  );
}

interface FoundItem {
  id: string;
  name: string;
  code: string;
}

/** Stands for the server: it answers after a moment, slowly to "slow", and fails on "lost". */
function finder(t: Words) {
  const items: FoundItem[] = [
    { id: 'pump5', name: t('itemPump5'), code: t('itemPump5Code') },
    { id: 'pump7', name: t('itemPump7'), code: t('itemPump7Code') },
    { id: 'surface', name: t('itemSurface'), code: t('itemSurfaceCode') },
    { id: 'panel', name: t('itemPanel'), code: t('itemPanelCode') },
    { id: 'starter', name: t('itemStarter'), code: t('itemStarterCode') },
    { id: 'set', name: t('itemSet'), code: t('itemSetCode') },
    { id: 'slow', name: t('itemSlow'), code: t('itemSlowCode') },
  ];
  return async (words: string): Promise<FoundItem[]> => {
    const wanted = words.toLowerCase();
    await new Promise((resolve) => setTimeout(resolve, wanted === 'slow' ? 2500 : 150));
    if (wanted === 'lost') throw new Error('The preview fails on this word.');
    return items.filter((item) => `${item.name} ${item.code}`.toLowerCase().includes(wanted));
  };
}

function suggestWords(t: Words): SuggestWords {
  return {
    list: t('findList'),
    waiting: t('findWaiting'),
    nothing: t('findNothing'),
    failed: t('findFailed'),
    again: t('tryAgain'),
    found: (count) => (count === 1 ? t('findFoundOne') : t('findFound', { count: String(count) })),
  };
}

const drawnItem = (item: FoundItem) => (
  <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
    <span className="min-w-0 break-words">{item.name}</span>
    <span className="text-text-muted">{item.code}</span>
  </span>
);

function AddItem({ panel }: { panel: string }) {
  const t = useTranslations('design.controls');
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string>();
  return (
    <>
      <Field id={`${panel}-find`} label={t('find')} helper={t('findHint')}>
        <SuggestBox
          text={text}
          onTextChange={setText}
          find={finder(t)}
          itemKey={(item) => item.id}
          item={drawnItem}
          onChoose={(item) => {
            setText('');
            setAdded(item.name);
          }}
          words={suggestWords(t)}
        />
      </Field>
      {added === undefined ? null : <p>{t('found', { item: added })}</p>}
    </>
  );
}

const HOLD_SECONDS = 10;

/**
 * Stands for `useHeld` of the web app: the press waits here and is never sent anywhere. The clock
 * runs while something is held and neither the pointer nor the focus is on the notice. These three
 * are facts of their own, read as they are now and not as they were last drawn, since the focus
 * leaves the notice while Undo is still being answered.
 */
function HeldReply() {
  const t = useTranslations('design.controls');
  const count = useRef(0);
  // One waits from the start with its clock standing still, so that the preview shows it.
  const [held, setHeld] = useState<{ key: string } | null>({ key: 'first' });
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [sent, setSent] = useState(false);
  const clock = useRef({ waits: true, pointer: false, focus: false, left: HOLD_SECONDS * 1000 });
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (endsAt === null) return undefined;
    const timer = setTimeout(() => {
      clock.current.waits = false;
      setHeld(null);
      setEndsAt(null);
      setSent(true);
    }, endsAt - Date.now());
    return () => {
      clearTimeout(timer);
    };
  }, [endsAt]);
  const change = (now: Partial<typeof clock.current>) => {
    if (endsAt !== null) clock.current.left = Math.max(0, endsAt - Date.now());
    Object.assign(clock.current, now);
    const { waits, pointer, focus, left } = clock.current;
    setEndsAt(waits && !pointer && !focus ? Date.now() + left : null);
  };
  return (
    <>
      <HeldNotice
        held={held}
        endsAt={endsAt}
        seconds={HOLD_SECONDS}
        pauseProps={{
          onPointerEnter: () => {
            change({ pointer: true });
          },
          onPointerLeave: () => {
            change({ pointer: false });
          },
          onFocus: () => {
            change({ focus: true });
          },
          onBlur: () => {
            change({ focus: false });
          },
        }}
        text={(seconds) =>
          seconds === 1 ? t('goesLast') : t('goes', { seconds: String(seconds) })
        }
        hint={t('goesHint')}
        undoLabel={t('undo')}
        onUndo={() => {
          change({ waits: false });
          setHeld(null);
          button.current?.focus();
        }}
      />
      <div className={join('flex flex-wrap items-center gap-3', roomForButtons)}>
        <Button
          ref={button}
          variant="secondary"
          onClick={() => {
            count.current += 1;
            setSent(false);
            setHeld({ key: String(count.current) });
            change({ waits: true, left: HOLD_SECONDS * 1000 });
          }}
        >
          {t('sendReply')}
        </Button>
        <span role="status">{sent ? t('sent') : ''}</span>
      </div>
    </>
  );
}

function AskingOneThing() {
  const t = useTranslations('design.controls');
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
        {t('ready')}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          setText('');
          setItem(null);
          setAsked('swap');
        }}
      >
        {t('swap')}
      </Button>
      <Question
        open={asked === 'ready'}
        onOpenChange={close}
        title={t('readyAsk')}
        detail={t('readyDetail')}
        confirmLabel={t('ready')}
        keepLabel={t('readyNo')}
        field={{
          label: t('weight'),
          helper: t('weightHint'),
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
          problem: Number(weight) > 0 ? undefined : t('weightMissing'),
        }}
        reason={{
          label: t('askWhy'),
          required: true,
          maxLength: 200,
          missingText: t('askWhyMissing'),
        }}
        onConfirm={close}
        failed={t('didNotOpen')}
      />
      <Question
        open={asked === 'swap'}
        onOpenChange={close}
        title={t('swapAsk')}
        detail={t('swapDetail')}
        confirmLabel={t('swap')}
        keepLabel={t('swapNo')}
        field={{
          label: t('swapItem'),
          control: (
            <SuggestBox
              text={text}
              onTextChange={(next) => {
                setText(next);
                setItem(null);
              }}
              find={finder(t)}
              itemKey={(found) => found.id}
              item={drawnItem}
              onChoose={(found) => {
                setText(found.name);
                setItem(found);
              }}
              words={suggestWords(t)}
            />
          ),
          problem: item === null ? t('swapMissing') : undefined,
        }}
        onConfirm={close}
        failed={t('didNotOpen')}
      />
    </div>
  );
}

/** What the server answers to a press on a page that is no longer true. */
const refusedPumps = (t: Words): CommandFailure => ({
  error: 'changed_since_read',
  attempt: 1,
  asRead: {
    changed: ['pumps', 'place'],
    by: { kind: 'person', name: t('pumpBy') },
    at: '2026-12-24T11:20:00.000Z',
    now: { pumps: '60', place: t('pumpPlaceNow') },
  },
});

/** Stands for a page read before another person changed the order: the first press is refused. */
function AskingWhatChanged() {
  const t = useTranslations('design.controls');
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<CommandFailure>();
  const [sent, setSent] = useState<string>();
  const { seen, changed, otherFailure } = useAsRead(
    { pumps: '10', place: t('pumpPlaceWas') },
    failure,
    {
      pumps: { label: t('pumpCount'), show: (count) => count },
      place: { label: t('pumpPlace'), show: (place) => place },
    },
  );
  return (
    <div className={join('flex flex-wrap items-center gap-3', roomForButtons)}>
      <Button
        variant="secondary"
        onClick={() => {
          setSent(undefined);
          setOpen(true);
        }}
      >
        {t('pump')}
      </Button>
      <span role="status">{sent === undefined ? '' : t('pumpSent', { count: sent })}</span>
      <Question
        open={open}
        onOpenChange={setOpen}
        title={t('pumpAsk')}
        // Its own words are of what is sent, so that they never say another figure than the notice.
        detail={t('pumpDetail', { count: seen.pumps })}
        confirmLabel={t('pump')}
        keepLabel={t('pumpNo')}
        changed={changed}
        error={otherFailure === undefined ? undefined : t('didNotOpen')}
        reason={{
          label: t('askWhy'),
          required: false,
          maxLength: 200,
          missingText: t('askWhyMissing'),
        }}
        onConfirm={() => {
          if (failure === undefined) {
            setFailure(refusedPumps(t));
            return;
          }
          setSent(seen.pumps);
          setFailure(undefined);
          setOpen(false);
        }}
        failed={t('didNotOpen')}
      />
    </div>
  );
}

/** The same with facts too many to show: they are only named, and the page has to be read again. */
function AskingWhatIsOnlyNamed() {
  const t = useTranslations('design.controls');
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<CommandFailure>();
  const { changed } = useAsRead({ prices: 'as-opened' }, failure, {
    prices: { label: t('pricesFact') },
  });
  return (
    <div className={join('flex', roomForButtons)}>
      <Button
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('prices')}
      </Button>
      <Question
        open={open}
        onOpenChange={setOpen}
        title={t('pricesAsk')}
        detail={t('pricesDetail')}
        confirmLabel={t('prices')}
        keepLabel={t('pumpNo')}
        changed={changed}
        onConfirm={() => {
          setFailure((last) => ({
            error: 'changed_since_read',
            attempt: (last?.attempt ?? 0) + 1,
            asRead: {
              changed: ['prices'],
              by: { kind: 'person', name: t('pumpBy') },
              at: '2026-12-24T11:20:00.000Z',
              now: { prices: 'as-they-are-now' },
            },
          }));
        }}
        failed={t('didNotOpen')}
      />
    </div>
  );
}

const REPLIES = ['chomu', 'bassi', 'ramdev'] as const;

/** The same list as the server draws at a page's width, here with buttons and in half a page. */
function Replies({ theme }: { theme: string }) {
  const t = useTranslations('design.parts');
  const [open, setOpen] = useState<(typeof REPLIES)[number] | null>(null);
  return (
    <ListBeside
      // The regions of a page need names of their own, and this list stands in each panel.
      listLabel={t('besideRow.listIn', { theme })}
      list={
        <BesideRows label={t('besideRow.list')}>
          {REPLIES.map((id) => (
            <BesideRow key={id} id={id} chosen={id === open}>
              <button
                type="button"
                onClick={() => {
                  setOpen(id);
                }}
              >
                <span className="font-medium">{t(`besideRow.${id}`)}</span>
                <span className="text-text-muted">{t(`besideRow.${id}Asks`)}</span>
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
              label: t('besideRow.label', { village: t(`besideRow.${open}`) }),
              body: (
                <>
                  <h4 className="text-h3">{t(`besideRow.${open}`)}</h4>
                  <p>{t(`besideRow.${open}Reply`)}</p>
                  <p>{t('fact.emailValue')}</p>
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
          {t('besideRow.back')}
        </button>
      }
      nothing={<p className="text-text-muted">{t('besideRow.nothing')}</p>}
    />
  );
}

/** The parts that ask, find, sort and wait, in one theme of the design preview. */
export function AskingParts({
  panel,
  theme,
}: {
  panel: string;
  /** The panel's own heading. */
  theme: string;
}) {
  const t = useTranslations('design.controls');
  const parts = useTranslations('design.parts');
  return (
    <>
      <Shelf title={t('sorting')}>
        <SortedTable />
      </Shelf>
      <Shelf title={t('finding')}>
        <AddItem panel={panel} />
      </Shelf>
      <Shelf title={parts('beside')}>
        <Replies theme={theme} />
      </Shelf>
      <Shelf title={t('waiting')}>
        <HeldReply />
      </Shelf>
      <Shelf title={t('needs')}>
        <AskingOneThing />
      </Shelf>
      <Shelf title={t('changedSince')}>
        <AskingWhatChanged />
        <AskingWhatIsOnlyNamed />
      </Shelf>
    </>
  );
}
