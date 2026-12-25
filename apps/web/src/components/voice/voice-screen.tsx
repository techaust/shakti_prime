'use client';

import type {
  VoiceCommandDto,
  VoiceDraft,
  VoiceRoomMessage,
  VoiceSessionResponse,
} from '@shakti/contracts';
import { Button, cn } from '@shakti/ui';
import { ICON_SIZE, TalkIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { readVoiceCommands, readVoiceToday } from '../../actions/voice';
import type { SourceReader } from '../../screens/ask';
import {
  dayMinutesLeft,
  microphoneProblem,
  oldestFirst,
  withCommands,
  withSources,
  type MicrophoneProblem,
  type TalkLine,
  type TalkMode,
} from '../../screens/talk';
import { FailureMessage } from '../screens/failure';
import { keepTab } from '../screens/typed-fields';
import { useOpenedFor } from '../screens/opened-for';
import { openedForHeader } from '../../opened-for';
import { leaveIfSignedOut, type CommandFailure } from '../screens/use-command';
import { PageLayout } from '../shell/page-layout';
import type { Live } from './live-talk';
import { voiceRoomConnector, voiceSupported, type VoiceConnection, type VoiceRoom } from './room';

// The first page is light: what a talk, a request to confirm, a drafted rule or a typed question
// needs is loaded when there is one (docs/03-roadmap-appendix/phase2.md §7.5). A start loads what
// its talk shows before it joins the room. The box to type in is fetched as soon as the page
// stands: it is shown when a talk fails, which is when the signal may be gone.
const loadTalk = () => import('./live-talk');
const loadCommands = () => import('./voice-commands');
const loadDrafts = () => import('./talk-drafts');
const loadEnded = () => import('./talk-ended');
const LiveTalk = dynamic(() => loadTalk().then((m) => m.LiveTalk));
const TalkNotices = dynamic(() => loadTalk().then((m) => m.TalkNotices));
const VoiceCommands = dynamic(() => loadCommands().then((m) => m.VoiceCommands));
const TalkDrafts = dynamic(() => loadDrafts().then((m) => m.TalkDrafts));
const TalkEnded = dynamic(() => loadEnded().then((m) => m.TalkEnded));
const loadTyped = () => import('./typed-question');
const TypedQuestion = dynamic(() => loadTyped().then((m) => m.TypedQuestion));

/** The talks the first page offers, in its order (VC1 adds Command). */
const TALKS: readonly TalkMode[] = ['ask', 'command', 'teach'];

/** Why a talk ended: the worker's reasons, or the connection lost. */
type EndReason = Extract<VoiceRoomMessage, { type: 'ended' }>['reason'] | 'lost';

interface Ended {
  reason: EndReason;
  mode: TalkMode;
  minutes: number;
  recorded: boolean;
  lines: readonly TalkLine[];
  drafted: boolean;
}

/**
 * `/voice` (docs/03-roadmap-appendix/phase2.md §7.5): the three talks and the recording question,
 * asked before each one with no answer filled in; the talk, with what Shakti is doing as the
 * page's title; and what is left of it afterwards. What waits for the person, a spoken request to
 * confirm (VC1) or a drafted rule to check, stands above the talk and stays when it ends.
 *
 * When a talk cannot be held at all (not set up, stopped for everyone, no minutes left today, a
 * start that failed, a talk that broke off), a text box asks Ask the Business instead
 * (`TypedQuestion`). The minutes left today and the minutes left in the talk are kept apart: the
 * worker reports the talk's, and the day's come from the server again after every talk.
 */
export function VoiceScreen({
  setUp,
  stopped: stoppedAtFirst = false,
  canAsk,
  minutesLeft,
  sessionMaxMinutes,
  companies,
  reader,
  openCommands = [],
  openFailure,
}: {
  setUp: boolean;
  /** An Executive stopped Talk to Shakti for everyone (`voice.stop.set`). */
  stopped?: boolean;
  /** The person may use Ask the Business, which answers a typed question. */
  canAsk: boolean;
  minutesLeft: number;
  sessionMaxMinutes: number;
  companies: readonly { id: number; name: string }[];
  reader: SourceReader;
  /** VC1: the person's open proposals of the last minutes, read under their sign-in. */
  openCommands?: readonly VoiceCommandDto[];
  /** Why those proposals could not be read. */
  openFailure?: CommandFailure | undefined;
}) {
  const t = useTranslations('voice');
  const openedFor = useOpenedFor();
  const [mode, setMode] = useState<TalkMode>('ask');
  const [record, setRecord] = useState<'yes' | 'no' | undefined>();
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  const [microphone, setMicrophone] = useState<MicrophoneProblem | undefined>();
  const [live, setLive] = useState<Live | undefined>();
  const [ended, setEnded] = useState<Ended | undefined>();
  const [stopped, setStopped] = useState(stoppedAtFirst);
  /** A talk could not be held: the text box shows until one is. */
  const [typing, setTyping] = useState(false);
  /**
   * The box itself, once it is here. Drawn by `dynamic()` as a talk fails, it would take the page
   * away with the signal gone, and the keyboard's place while it comes.
   */
  const [Typed, setTyped] = useState<typeof TypedQuestion>();
  const [left, setLeft] = useState(minutesLeft);
  const [talkLength, setTalkLength] = useState(sessionMaxMinutes);
  const [commands, setCommands] = useState<readonly VoiceCommandDto[]>(() =>
    oldestFirst(openCommands),
  );
  const [drafts, setDrafts] = useState<readonly VoiceDraft[]>([]);
  const body = useRef<HTMLDivElement>(null);
  // The room of the talk under way, left when the talk ends or the page closes; the talk as it
  // stands, for what its end keeps; and whether the button to talk is held now.
  const roomRef = useRef<VoiceRoom | undefined>(undefined);
  const talk = useRef<{ live: Live; recorded: boolean; drafted: boolean } | undefined>(undefined);
  const lineId = useRef(0);
  const holding = useRef(false);

  const fetchTyped = () =>
    loadTyped().then(
      (m) => {
        setTyped(() => m.TypedQuestion);
      },
      () => undefined,
    );
  useEffect(() => {
    void fetchTyped();
  }, []);

  // A company changed in another tab does not cut a talk off: the person is asked first.
  const talking = starting || live !== undefined;
  useEffect(() => (talking ? keepTab() : undefined), [talking]);

  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      // React's checks in development run this again at once, also when a talk's parts arrive: only
      // a page that is still gone afterwards leaves the room.
      queueMicrotask(() => {
        if (here.current) return;
        void roomRef.current?.leave();
        roomRef.current = undefined;
      });
    };
  }, []);

  // The buttons that began or ended a talk go with it: the focus goes to what took their place.
  const phase = live !== undefined ? 'talk' : ended !== undefined ? 'ended' : 'start';
  const shownPhase = useRef(phase);
  useEffect(() => {
    if (shownPhase.current === phase) return;
    shownPhase.current = phase;
    // At the top, where the title says what changed: focused alone, a phone would scroll past it.
    body.current?.focus({ preventScroll: true });
    document.documentElement.scrollTop = 0;
  }, [phase]);

  function fail(error: string) {
    leaveIfSignedOut(error);
    setFailure((previous) => ({ error, attempt: (previous?.attempt ?? 0) + 1 }));
  }

  /** The day's minutes from the server again; the screen keeps what it had if that fails. */
  async function refreshToday() {
    const today = await readVoiceToday().catch(() => undefined);
    if (today?.ok !== true) return;
    setLeft(today.data.minutesLeft);
    setTalkLength(today.data.sessionMaxMinutes);
    setStopped(today.data.stopped);
  }

  /** A start that did not become a talk: the recording question is asked again, or typing helps. */
  function notStarted() {
    setRecord(undefined);
    typeInstead();
    // The button turned off under the focus, which would start again from the top of the page.
    body.current?.focus({ preventScroll: true });
  }
  function typeInstead() {
    setTyping(true);
    if (Typed === undefined) void fetchTyped();
  }
  function failStart(error: string) {
    notStarted();
    fail(error);
  }

  /** Changes the talk under way, if this room is still its room. */
  function change(room: VoiceRoom, next: (live: Live) => Live) {
    if (roomRef.current !== room || talk.current === undefined) return;
    const now = next(talk.current.live);
    talk.current = { ...talk.current, live: now };
    setLive(now);
  }

  /** Leaves the room, if this talk still holds it, and shows what is left of the talk. */
  function finish(room: VoiceRoom, reason: EndReason) {
    if (roomRef.current !== room) return;
    roomRef.current = undefined;
    void room.leave();
    const last = talk.current;
    talk.current = undefined;
    setLive(undefined);
    if (last !== undefined) {
      setEnded({
        reason,
        mode: last.live.mode,
        minutes: Math.max(1, Math.round((Date.now() - last.live.startedAt) / 60_000)),
        // Only a Teach talk is ever kept, and only with a yes.
        recorded: last.recorded && last.live.mode === 'teach',
        lines: last.live.lines,
        drafted: last.drafted,
      });
    }
    if (reason === 'failed' || reason === 'lost') typeInstead();
    // Asked again before the next talk; the day's minutes as the server now counts them.
    setRecord(undefined);
    void refreshToday();
  }

  function onMessage(room: VoiceRoom, message: VoiceRoomMessage) {
    if (roomRef.current !== room) return;
    switch (message.type) {
      case 'ended':
        finish(room, message.reason);
        return;
      case 'command':
        // VC1: a filing names its group only; its proposals are read under the person's sign-in.
        void readVoiceCommands({ groupId: message.groupId })
          .then((read) => {
            if (read.ok) setCommands((current) => withCommands(current, read.data));
          })
          .catch(() => undefined);
        return;
      case 'draft':
        if (talk.current !== undefined) talk.current.drafted = true;
        setDrafts((all) =>
          all.some((draft) => draft.id === message.draft.id) ? all : [...all, message.draft],
        );
        return;
      case 'state':
        // A weak connection: the microphone is on only while the button is held. A reply can end
        // while the person already holds it for the next question.
        if (message.state === 'push_to_talk' && !holding.current)
          void room.setMicrophone(false).catch(() => undefined);
        change(room, (now) => ({
          ...now,
          state: message.state,
          byHand: message.state === 'push_to_talk' || (now.byHand && message.state !== 'listening'),
        }));
        return;
      case 'faults':
        change(room, (now) => ({ ...now, faults: message.faults }));
        return;
      case 'minutes':
        change(room, (now) => ({ ...now, minutesLeft: message.minutesLeft }));
        return;
      case 'caption':
        lineId.current += 1;
        change(room, (now) => ({
          ...now,
          lines: [
            ...now.lines,
            { id: lineId.current, speaker: message.speaker, text: message.text, sources: [] },
          ],
        }));
        return;
      case 'cards':
        change(room, (now) => ({ ...now, lines: withSources(now.lines, message.cards) }));
    }
  }

  function onConnection(room: VoiceRoom, connection: VoiceConnection) {
    if (connection === 'lost') {
      finish(room, 'lost');
      return;
    }
    change(room, (now) => ({ ...now, reconnecting: connection === 'reconnecting' }));
  }

  async function start() {
    if (record === undefined || starting) return;
    setFailure(undefined);
    setMicrophone(undefined);
    // A browser that cannot hold a talk: nothing is started on the BOS either.
    if (!voiceSupported()) {
      failStart('voice_browser');
      return;
    }
    const connector = voiceRoomConnector();
    setStarting(true);
    try {
      // What the talk shows comes first: without it, no talk is begun that nobody could follow.
      await Promise.all([
        loadTalk(),
        loadEnded(),
        // A talk needs no box to type in: one that cannot come stops nothing.
        fetchTyped(),
        ...(mode === 'command' ? [loadCommands()] : []),
        ...(mode === 'teach' ? [loadDrafts()] : []),
      ]);
      const response = await fetch('/api/v1/voice/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...openedForHeader(openedFor) },
        body: JSON.stringify({ mode, consentRecording: record === 'yes' }),
      });
      if (!response.ok) {
        const envelope = (await response.json().catch(() => undefined)) as
          { error?: { code?: string; details?: { reason?: string } } } | undefined;
        failStart(envelope?.error?.details?.reason ?? envelope?.error?.code ?? 'internal');
        void refreshToday();
        return;
      }
      const session = (await response.json()) as VoiceSessionResponse;
      let room: VoiceRoom;
      try {
        room = await connector(session.livekit);
      } catch {
        failStart('voice_connection');
        void refreshToday();
        return;
      }
      if (!here.current) {
        // The person left the page while the room was opening: nobody would be there to end it.
        void room.leave();
        return;
      }
      roomRef.current = room;
      holding.current = false;
      setLeft(session.limits.minutesRemainingToday);
      setTyping(false);
      setEnded(undefined);
      const begun: Live = {
        room,
        mode,
        startedAt: Date.now(),
        state: 'listening',
        asking: true,
        byHand: false,
        faults: [],
        reconnecting: false,
        soundBlocked: false,
        minutesLeft: session.limits.maxSessionMinutes,
        dayMinutesAtStart: session.limits.minutesRemainingToday,
        talkMinutes: session.limits.maxSessionMinutes,
        lines: [],
      };
      talk.current = { live: begun, recorded: record === 'yes', drafted: false };
      setLive(begun);
      // After the talk is shown: the room hands each handler what came before it.
      room.onMessage((message) => {
        onMessage(room, message);
      });
      room.onConnection((connection) => {
        onConnection(room, connection);
      });
      // The worker hears the person through the same connection, so it is told, and goes on with
      // the button and typed questions.
      room.onWeakConnection(() => {
        if (roomRef.current === room)
          void room.send({ type: 'weak_connection' }).catch(() => undefined);
      });
      room.onSoundBlocked((soundBlocked) => {
        change(room, (now) => ({ ...now, soundBlocked }));
      });
      try {
        await room.setMicrophone(true);
        change(room, (now) => ({ ...now, asking: false }));
      } catch (error) {
        // The person or the browser said no to the microphone, or there is none.
        if (roomRef.current !== room) return;
        roomRef.current = undefined;
        talk.current = undefined;
        void room.leave();
        setLive(undefined);
        notStarted();
        const problem = microphoneProblem(error);
        if (problem === undefined) fail('voice_microphone');
        else setMicrophone(problem);
        void refreshToday();
      }
    } catch {
      failStart('voice_connection');
    } finally {
      setStarting(false);
    }
  }

  const canTalk = setUp && !stopped;
  const instead = live === undefined && canAsk && (typing || !canTalk || left === 0);
  const today = t('minutesLeft', { minutes: live === undefined ? left : dayMinutesLeft(live) });

  return (
    <PageLayout
      width="detail"
      title={live !== undefined ? <TalkState live={live} /> : t(ended ? 'ended.title' : 'title')}
      description={
        live !== undefined
          ? `${live.asking ? `${t('live.asking.detail')} ` : ''}${t('live.talkMinutesLeft', { minutes: live.minutesLeft })}. ${today}.`
          : ended !== undefined
            ? [
                ended.reason === 'ended' ? '' : t(`ended.${ended.reason}`),
                t('ended.lasted', { minutes: ended.minutes }),
                t(ended.recorded ? 'ended.recording' : 'ended.noRecording'),
              ]
                .filter((sentence) => sentence !== '')
                .join(' ')
            : t('intro')
      }
      {...(ended !== undefined && live === undefined && canTalk && left > 0
        ? {
            primary: (
              <Button
                onClick={() => {
                  setEnded(undefined);
                }}
              >
                <TalkIcon aria-hidden />
                {t('ended.againButton')}
              </Button>
            ),
          }
        : {})}
    >
      <div
        ref={body}
        tabIndex={-1}
        role="group"
        aria-label={t(
          phase === 'start' ? 'title' : phase === 'talk' ? 'live.heading' : 'ended.title',
        )}
        className="flex min-w-0 flex-col gap-6 outline-none"
      >
        {live !== undefined || canTalk ? null : (
          <NoticeBand
            tone="plain"
            title={setUp ? t('stopped.title') : t('notSetUp')}
            {...(setUp || canAsk
              ? {
                  detail: [setUp ? t('stopped.detail') : '', canAsk ? t('write') : '']
                    .filter((sentence) => sentence !== '')
                    .join(' '),
                }
              : {})}
          />
        )}
        {live === undefined ? null : <TalkNotices live={live} />}
        {openFailure === undefined || commands.length > 0 ? null : (
          <div className="flex flex-col gap-1">
            <p>{t('command.notRead')}</p>
            <FailureMessage failure={openFailure} />
          </div>
        )}
        {commands.length === 0 ? null : (
          <VoiceCommands commands={commands} onChange={setCommands} />
        )}
        {drafts.length === 0 ? null : <TalkDrafts drafts={drafts} companies={companies} />}
        {live !== undefined ? (
          <LiveTalk
            live={live}
            reader={reader}
            onHold={(held) => {
              holding.current = held;
              void live.room.setMicrophone(held).catch(() => undefined);
              void live.room.send({ type: 'push_to_talk', held }).catch(() => undefined);
            }}
            onEnd={() => {
              finish(live.room, 'ended');
            }}
          />
        ) : ended !== undefined ? (
          <TalkEnded
            mode={ended.mode}
            lines={ended.lines}
            drafted={ended.drafted}
            reader={reader}
          />
        ) : canTalk ? (
          <StartForm
            mode={mode}
            record={record}
            starting={starting}
            noMinutes={left === 0}
            failure={failure}
            microphone={microphone}
            onMode={setMode}
            onRecord={setRecord}
            onStart={() => void start()}
          />
        ) : null}
        {live === undefined ? (
          <p className="text-text-muted" role="status">
            {today}
            {canTalk && left > 0 ? `. ${t('sessionLength', { minutes: talkLength })}` : '.'}
          </p>
        ) : null}
        {!instead ? null : !typing ? (
          <TypedQuestion reader={reader} />
        ) : Typed === undefined ? null : (
          <Typed reader={reader} />
        )}
      </div>
    </PageLayout>
  );
}

/** What Shakti is doing, in words, as the title of a talk; read out as it changes. */
function TalkState({ live }: { live: Live }) {
  const t = useTranslations('voice.live');
  const state = live.asking && live.state === 'listening' ? 'asking' : live.state;
  const moves = state === 'listening' || state === 'speaking';
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden
        className={cn(
          'size-3 shrink-0 rounded-full',
          moves && 'animate-pulse motion-reduce:animate-none',
          state === 'listening'
            ? 'bg-success'
            : state === 'speaking'
              ? 'bg-accent'
              : state === 'thinking'
                ? 'bg-warning'
                : 'bg-text-muted',
        )}
      />
      <span role="status" className="min-w-0">
        {state === 'asking' ? t('asking.title') : t(state)}
      </span>
    </span>
  );
}

function StartForm({
  mode,
  record,
  starting,
  noMinutes,
  failure,
  microphone,
  onMode,
  onRecord,
  onStart,
}: {
  mode: TalkMode;
  record: 'yes' | 'no' | undefined;
  starting: boolean;
  noMinutes: boolean;
  failure: CommandFailure | undefined;
  /** The last start had no microphone, and why. */
  microphone: MicrophoneProblem | undefined;
  onMode: (mode: TalkMode) => void;
  onRecord: (record: 'yes' | 'no') => void;
  onStart: () => void;
}) {
  const t = useTranslations('voice');
  const waitsFor = starting
    ? t('start.starting')
    : noMinutes
      ? t('start.noMinutes')
      : record === undefined
        ? t('start.answerFirst')
        : '';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
      className="flex min-w-0 flex-col gap-6"
    >
      {microphone === undefined ? null : (
        <NoticeBand
          tone="failed"
          title={t(`microphone.${microphone}.title`)}
          detail={t(`microphone.${microphone}.detail`)}
        />
      )}
      <div className="flex min-w-0 flex-col gap-6">
        <RadioField
          legend={t('start.mode')}
          name="mode"
          look="cards"
          value={mode}
          onValueChange={onMode}
          options={TALKS.map((talk) => ({
            value: talk,
            label: t(`start.${talk}`),
            detail: t(`start.${talk}Hint`),
          }))}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <RadioField
            legend={t('start.recording')}
            name="record"
            look="chips"
            value={record}
            onValueChange={onRecord}
            options={[
              { value: 'yes', label: t('start.recordYes') },
              { value: 'no', label: t('start.recordNo') },
            ]}
          />
          <p className="text-text-muted text-body-dense">{t('start.recordingHint')}</p>
        </div>
      </div>
      <FailureMessage failure={failure} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={record === undefined || starting || noMinutes}>
          <TalkIcon aria-hidden className={ICON_SIZE.inline} />
          {t('start.startButton')}
        </Button>
        <p role="status" className="text-text-muted">
          {waitsFor}
        </p>
      </div>
    </form>
  );
}
