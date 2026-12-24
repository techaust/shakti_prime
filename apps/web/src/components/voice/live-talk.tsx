'use client';

import type { VoiceFault, VoiceState } from '@shakti/contracts';
import { Button, Field, Textarea } from '@shakti/ui';
import { ICON_SIZE, TalkIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { SourceReader } from '../../screens/ask';
import type { TalkLine, TalkMode } from '../../screens/talk';
import type { VoiceRoom } from './room';
import { TalkLines } from './talk-lines';

/** A talk under way, as the room's messages leave it. */
export interface Live {
  room: VoiceRoom;
  mode: TalkMode;
  /** When it began, for how long it lasted. */
  startedAt: number;
  /** What Shakti is doing, as the worker says. */
  state: VoiceState;
  /** The browser has not given the microphone yet: Shakti may listen, and hears nothing. */
  asking: boolean;
  /** Speech goes by the button that is held: the line is weak, or hearing does not work. */
  byHand: boolean;
  /** What is wrong now, as the worker says: each has its own sentence. */
  faults: readonly VoiceFault[];
  /** The room is finding its way back after the network dropped. */
  reconnecting: boolean;
  /** The browser holds Shakti's voice until the person turns sound on. */
  soundBlocked: boolean;
  /** The minutes left in this talk, as the worker reports them. */
  minutesLeft: number;
  /** The day's minutes left when the talk started, and the talk's own longest length. */
  dayMinutesAtStart: number;
  talkMinutes: number;
  lines: readonly TalkLine[];
}

/** The longest typed question (`VoicePageMessage.text`). */
const TEXT_MAX = 2000;

/** How far below the window the newest line may begin and still be followed, in pixels. */
const FOLLOWED = 400;

/**
 * What is wrong in a talk under way, first under its title: the rules and the actions that wait
 * stand under it, so a fault is seen however many there are.
 */
export function TalkNotices({ live }: { live: Live }) {
  const t = useTranslations('voice.live');
  const byButton = t('holdOrType');
  const said = live.faults.some((fault) => fault === 'speech' || fault === 'network');
  return (
    <>
      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {live.reconnecting ? (
          <NoticeBand
            tone="plain"
            title={t('reconnecting.title')}
            detail={t('reconnecting.detail')}
          />
        ) : null}
        {live.faults.map((fault) => (
          <NoticeBand
            key={fault}
            tone="plain"
            title={t(`fault.${fault}`)}
            {...(live.byHand && (fault === 'speech' || fault === 'network')
              ? { detail: byButton }
              : {})}
          />
        ))}
        {live.byHand && !said ? <NoticeBand tone="plain" title={byButton} /> : null}
      </div>
      {live.soundBlocked ? (
        <NoticeBand
          tone="plain"
          title={t('soundBlocked.title')}
          detail={t('soundBlocked.detail')}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void live.room.startSound().catch(() => undefined);
              }}
            >
              {t('turnOnSound')}
            </Button>
          }
        />
      ) : null}
    </>
  );
}

/**
 * A talk under way: what was said, and at the foot the box to type in, which works
 * at any moment, the button to hold on a weak line, and the way to end it. What Shakti is doing
 * stands in the page's title (`VoiceScreen`).
 */
export function LiveTalk({
  live,
  reader,
  onHold,
  onEnd,
}: {
  live: Live;
  reader: SourceReader;
  onHold: (held: boolean) => void;
  onEnd: () => void;
}) {
  const t = useTranslations('voice.live');
  const newest = useRef<HTMLDivElement>(null);
  const count = live.lines.length;

  // The newest line stays in sight, unless the person has gone up to read an earlier one.
  useEffect(() => {
    const end = newest.current;
    if (count === 0 || end === null) return;
    if (end.getBoundingClientRect().top - window.innerHeight < FOLLOWED)
      end.scrollIntoView({ block: 'nearest' });
  }, [count]);

  return (
    <>
      <section aria-label={t('captions')} className="max-w-form flex min-w-0 flex-col">
        {count === 0 ? (
          <p className="text-text-muted">{t('noCaptions')}</p>
        ) : (
          <TalkLines lines={live.lines} reader={reader} />
        )}
        <div ref={newest} aria-hidden className="scroll-mb-[var(--talk-foot,16rem)]" />
      </section>
      <TalkFoot live={live} onHold={onHold} onEnd={onEnd} />
    </>
  );
}

/** The foot of a talk, in reach of the thumb above the shell's own bar. */
function TalkFoot({
  live,
  onHold,
  onEnd,
}: {
  live: Live;
  onHold: (held: boolean) => void;
  onEnd: () => void;
}) {
  const t = useTranslations('voice.live');
  const [text, setText] = useState('');
  const [notSent, setNotSent] = useState(false);
  const command = live.mode === 'command';

  function send() {
    const words = text.trim();
    if (words === '') return;
    setText('');
    setNotSent(false);
    live.room.send({ type: 'text', text: words }).catch(() => {
      // The words go back to the box, unless the next ones are being typed there.
      setText((now) => (now === '' ? words : now));
      setNotSent(true);
    });
  }

  return (
    <div
      data-action-bar
      className="bg-surface border-border max-w-form sticky bottom-phone-bar z-10 flex flex-col gap-3 border-t py-3 md:bottom-0"
    >
      {live.byHand ? <HoldToTalk onHold={onHold} /> : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <Field
          id="voice-text"
          label={t(command ? 'typeRequest' : 'typeLabel')}
          {...(command ? { helper: t('typeRequestHint') } : {})}
          {...(notSent ? { error: <span role="alert">{t('notSent')}</span> } : {})}
          actions={
            <Button type="submit" variant="secondary" disabled={text.trim() === ''}>
              {t('send')}
            </Button>
          }
        >
          <Textarea
            rows={1}
            maxLength={TEXT_MAX}
            value={text}
            className="block min-h-0"
            onChange={(event) => {
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              // Enter sends, as in a chat; Shift and Enter begin a new line.
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send();
            }}
          />
        </Field>
      </form>
      <div className="flex flex-wrap items-center gap-2 max-md:[&>*]:grow">
        {live.mode === 'teach' ? (
          <Button
            variant="secondary"
            disabled={live.state === 'thinking'}
            onClick={() => {
              void live.room.send({ type: 'make_drafts' }).catch(() => undefined);
            }}
          >
            {t('makeDrafts')}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onEnd}>
          {t('end')}
        </Button>
      </div>
    </div>
  );
}

/** The microphone is on only while this is held: by the finger, the mouse, Space or Enter. */
function HoldToTalk({ onHold }: { onHold: (held: boolean) => void }) {
  const t = useTranslations('voice.live');
  const [held, setHeld] = useState(false);
  const now = useRef(false);

  function hold(on: boolean) {
    if (now.current === on) return;
    now.current = on;
    setHeld(on);
    onHold(on);
  }
  const letGo = () => {
    hold(false);
  };
  const isPress = (key: string) => key === ' ' || key === 'Enter';

  return (
    <Button
      className="touch-none select-none max-md:w-full md:self-start"
      onPointerDown={(event) => {
        if (event.button === 0) hold(true);
      }}
      onPointerUp={letGo}
      onPointerLeave={letGo}
      onPointerCancel={letGo}
      onBlur={letGo}
      // A long press on a phone would open the browser's own menu over the button.
      onContextMenu={(event) => {
        event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (isPress(event.key) && !event.repeat) hold(true);
      }}
      onKeyUp={(event) => {
        if (isPress(event.key)) letGo();
      }}
    >
      <TalkIcon aria-hidden className={ICON_SIZE.inline} />
      {t(held ? 'holding' : 'holdToTalk')}
    </Button>
  );
}
