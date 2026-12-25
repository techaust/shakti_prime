'use client';

import type { VoiceCommandDecisionDto, VoiceCommandDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { DoneIcon, ICON_SIZE, LessIcon } from '@shakti/ui/icons';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  confirmVoiceCommand,
  discardVoiceCommand,
  readVoiceCommandLinks,
  readVoiceCommands,
} from '../../actions/voice';
import { customerHref } from '../../screens/customers';
import {
  linksById,
  requestsOf,
  standingOf,
  toLink,
  withCommands,
  type CommandLinks,
} from '../../screens/talk';
import { FailureMessage } from '../screens/failure';
import { settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5): the proposals a spoken request
// was filed as. Each reading is put in words with the names the server read under the person's own
// sign-in when it was read; the room only ever said which group. Nothing runs until the person taps
// Confirm, which runs the action as them; Leave it puts the whole group aside. Shakti says "tap
// Confirm" aloud, so the button keeps that name.

const IST_DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const IST_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A press this soon after a request has come up was meant for the one before it. */
const SAME_PRESS_MS = 500;

/** The readings after a decision: the one confirmed, the rest of the group put aside. */
function decided(
  commands: readonly VoiceCommandDto[],
  decision: VoiceCommandDecisionDto,
): VoiceCommandDto[] {
  return commands.map((c) =>
    c.groupId !== decision.groupId || c.state !== 'proposed'
      ? c
      : { ...c, state: c.id === decision.confirmedId ? 'confirmed' : 'discarded' },
  );
}

/** One reading in words. */
function Reading({ command }: { command: VoiceCommandDto }) {
  const t = useTranslations('voice.command');
  const customer = command.customerName ?? t('unknownLead');
  const person = command.forSelf ? t('you') : (command.personName ?? t('unknownPerson'));
  const village = command.village;
  if (command.actionType === 'crm.opportunity.assign') {
    return (
      <>
        {village === null
          ? t('giveLead', { customer, person })
          : t('assignInVillage', { customer, village, person })}
      </>
    );
  }
  const due = new Date(command.dueAt ?? command.createdAt);
  const when = { day: IST_DAY.format(due), time: IST_TIME.format(due) };
  const kind = command.taskKind === 'follow_up' ? t('followUp') : t('callback');
  return (
    <>
      {village === null
        ? t('task', { kind, person, customer, ...when })
        : t('taskInVillage', { kind, person, customer, village, ...when })}
      {command.title === null ? null : (
        <span className="text-text-muted block">{command.title}</span>
      )}
    </>
  );
}

/**
 * What waits for the person's Confirm, one request at a time and the oldest first, and what came
 * of the others: a confirmed one with the way to what it changed.
 */
export function VoiceCommands({
  commands,
  onChange,
}: {
  commands: readonly VoiceCommandDto[];
  onChange: (change: (commands: readonly VoiceCommandDto[]) => VoiceCommandDto[]) => void;
}) {
  const t = useTranslations('voice.command');
  const newTab = useTranslations('voice')('newTab');
  const [links, setLinks] = useState<CommandLinks>({});
  const box = useRef<HTMLDivElement>(null);

  const unlinked = toLink(commands, links).join(' ');
  useEffect(() => {
    if (unlinked === '') return;
    // A link that cannot be read is no failure of what was done: the line stands without it.
    void settle(() => readVoiceCommandLinks({ commandIds: unlinked.split(' ') })).then((read) => {
      if (read.ok) setLinks((known) => ({ ...known, ...linksById(read.data) }));
    });
  }, [unlinked]);

  if (commands.length === 0) return null;
  const requests = requestsOf(commands).map((request) => ({ request, at: standingOf(request) }));
  const waiting = requests.filter(({ at }) => at === 'waits');
  const [first] = waiting;
  const done = requests.filter(({ at }) => at === 'confirmed');
  const notDone = requests.filter(({ at }) => at === 'discarded' || at === 'expired');
  return (
    <div ref={box} tabIndex={-1} className="flex min-w-0 flex-col gap-6 outline-none">
      {first === undefined ? null : (
        <section
          aria-labelledby="voice-commands"
          className="bg-accent-soft flex min-w-0 flex-col gap-3 rounded-xl px-4 py-3.5"
        >
          <div className="flex flex-col gap-0.5">
            <h2 id="voice-commands" className="text-h3">
              {t('heading')}
            </h2>
            <p className="text-text-muted" role="status">
              {t('intro')}
              {waiting.length === 1 ? '' : ` ${t('more', { count: waiting.length - 1 })}`}
            </p>
          </div>
          <Request
            key={first.request[0]?.groupId}
            request={first.request}
            onDecided={(decision) => {
              onChange((now) => decided(now, decision));
              // Its buttons have gone with it: what is next stands in the same place.
              box.current?.focus();
            }}
            onRead={(read) => {
              onChange((now) => withCommands(now, read));
            }}
          />
        </section>
      )}
      {done.length === 0 ? null : (
        <Section title={t('doneHeading')}>
          <ul className="flex flex-col gap-2.5">
            {done.map(({ request }) => {
              const command = request.find((c) => c.state === 'confirmed');
              if (command === undefined) return null;
              const link = links[command.id];
              return (
                <li key={command.id} className="flex min-w-0 items-start gap-2">
                  <span className="flex h-lh items-center">
                    <DoneIcon aria-hidden className={`${ICON_SIZE.inline} text-success shrink-0`} />
                  </span>
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p className="min-w-0 break-words">
                      <Reading command={command} />
                    </p>
                    {link?.accountId == null ? null : (
                      <Link
                        href={customerHref(link.accountId, link.entityId)}
                        target="_blank"
                        className="text-accent-text max-md:min-h-control-phone inline-flex items-center underline-offset-4 hover:underline"
                      >
                        {t('openLead')}
                        <span className="sr-only">{newTab}</span>
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {notDone.length === 0 ? null : (
        <Section title={t('notDoneHeading')}>
          <ul className="flex flex-col gap-2.5">
            {notDone.map(({ request, at }) =>
              request[0] === undefined ? null : (
                <li key={request[0].groupId} className="flex min-w-0 items-start gap-2">
                  <span className="flex h-lh items-center">
                    <LessIcon
                      aria-hidden
                      className={`${ICON_SIZE.inline} text-text-muted shrink-0`}
                    />
                  </span>
                  <div className="min-w-0 break-words">
                    <p>
                      <Reading command={request[0]} />
                    </p>
                    <p className="text-text-muted">
                      {t(at === 'expired' ? 'expired' : 'discarded')}
                    </p>
                  </div>
                </li>
              ),
            )}
          </ul>
        </Section>
      )}
    </div>
  );
}

/** One request that waits: its one reading, or the choice between several, with its two buttons. */
function Request({
  request,
  onDecided,
  onRead,
}: {
  request: readonly VoiceCommandDto[];
  onDecided: (decision: VoiceCommandDecisionDto) => void;
  /** The request as the server has it now, after it refused a press. */
  onRead: (commands: readonly VoiceCommandDto[]) => void;
}) {
  const t = useTranslations('voice.command');
  const groupId = request[0]?.groupId ?? '';
  const confirm = useCommand(confirmVoiceCommand, groupId);
  const discard = useCommand(discardVoiceCommand, groupId);
  const open = request.filter((c) => c.state === 'proposed' && !c.expired);
  const [chosen, setChosen] = useState<string | undefined>(
    open.length === 1 ? open[0]?.id : undefined,
  );
  // It may have come up under a finger that is still pressing the one before.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const wait = window.setTimeout(() => {
      setReady(true);
    }, SAME_PRESS_MS);
    return () => {
      window.clearTimeout(wait);
    };
  }, []);
  const entityIds = [...new Set(request.map((c) => c.entityId))];
  const pending = confirm.pending || discard.pending;
  const several = open.length > 1;

  /** Decided elsewhere, or its time ran out: the request is shown as it stands. */
  const onFailed = () => {
    void settle(() => readVoiceCommands({ groupId })).then((read) => {
      if (read.ok) onRead(read.data);
    });
  };

  return (
    <article aria-label={t(several ? 'chooseLabel' : 'cardLabel')}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen === undefined || pending || !ready) return;
          confirm.run({ id: chosen, entityIds }, onDecided, { onFailed });
        }}
      >
        {several ? (
          <RadioField
            legend={t('choose')}
            name={`voice-command-${groupId}`}
            value={chosen}
            onValueChange={setChosen}
            options={open.map((c) => ({ value: c.id, label: <Reading command={c} /> }))}
          />
        ) : (
          <p className="font-medium break-words">
            {open[0] === undefined ? null : <Reading command={open[0]} />}
          </p>
        )}
        <FailureMessage failure={confirm.failure ?? discard.failure} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={chosen === undefined || pending || !ready}>
            {t('confirmCommand')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending || !ready}
            onClick={() => {
              discard.run({ id: groupId, entityIds }, onDecided, { onFailed });
            }}
          >
            {t('leaveIt')}
          </Button>
          {several && chosen === undefined ? (
            <p className="text-text-muted">{t('chooseFirst')}</p>
          ) : null}
        </div>
      </form>
    </article>
  );
}
