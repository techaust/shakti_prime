'use client';

import type { VoiceCommandDecisionDto, VoiceCommandDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { confirmVoiceCommand, discardVoiceCommand } from '../../actions/voice';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5): the proposals a spoken request
// was filed as, one card per request. Each reading is put in words with the names the server read
// under the person's own sign-in when the card was read; the room only ever said which group.
// Nothing runs until the person taps Confirm, which runs the action as them; Discard puts the
// whole group aside.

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

/** The readings by group, newest group first, as the server listed them. */
export function groupsOf(commands: readonly VoiceCommandDto[]): VoiceCommandDto[][] {
  const groups = new Map<string, VoiceCommandDto[]>();
  for (const command of commands) {
    const group = groups.get(command.groupId) ?? [];
    group.push(command);
    groups.set(command.groupId, group);
  }
  return [...groups.values()];
}

/** The readings of `incoming` take the place of those of the same id; the rest stay. */
export function withCommands(
  current: readonly VoiceCommandDto[],
  incoming: readonly VoiceCommandDto[],
): VoiceCommandDto[] {
  const ids = new Set(incoming.map((c) => c.id));
  return [...incoming, ...current.filter((c) => !ids.has(c.id))];
}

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
        <span className="text-text-muted block text-sm">{command.title}</span>
      )}
    </>
  );
}

/** The cards of the person's proposals, newest first; none when there are none. */
export function VoiceCommands({
  commands,
  onChange,
}: {
  commands: readonly VoiceCommandDto[];
  onChange: (commands: VoiceCommandDto[]) => void;
}) {
  const t = useTranslations('voice.command');
  if (commands.length === 0) return null;
  return (
    <section aria-labelledby="voice-commands" className="flex flex-col gap-3">
      <h3 id="voice-commands" className="text-h3">
        {t('heading')}
      </h3>
      <p className="text-text-muted text-sm">{t('intro')}</p>
      <ul className="flex flex-col gap-3">
        {groupsOf(commands).map((group) => (
          <li key={group[0]?.groupId}>
            <CommandCard
              group={group}
              onDecided={(decision) => {
                onChange(decided(commands, decision));
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CommandCard({
  group,
  onDecided,
}: {
  group: readonly VoiceCommandDto[];
  onDecided: (decision: VoiceCommandDecisionDto) => void;
}) {
  const t = useTranslations('voice.command');
  const confirm = useCommand(confirmVoiceCommand);
  const discard = useCommand(discardVoiceCommand);
  const open = group.filter((c) => c.state === 'proposed' && !c.expired);
  const [chosen, setChosen] = useState<string | undefined>(
    open.length === 1 ? open[0]?.id : undefined,
  );
  const first = group[0];
  const groupId = first?.groupId ?? '';
  const entityIds = [...new Set(group.map((c) => c.entityId))];
  const confirmed = group.find((c) => c.state === 'confirmed');
  const pending = confirm.pending || discard.pending;
  const label = t(open.length > 1 ? 'chooseLabel' : 'cardLabel');

  if (first === undefined) return null;
  let status: string | undefined;
  if (confirmed !== undefined) status = t('confirmed');
  else if (group.every((c) => c.state === 'discarded')) status = t('discarded');
  else if (open.length === 0) status = t('expired');

  return (
    <article
      aria-label={label}
      className="border-border bg-surface flex flex-col gap-3 rounded-md border p-4"
    >
      {status !== undefined ? (
        <>
          <p className="break-words">
            <Reading command={confirmed ?? first} />
          </p>
          <p role="status" className="text-sm font-medium">
            {status}
          </p>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (chosen === undefined) return;
            confirm.run({ id: chosen, entityIds }, onDecided);
          }}
        >
          {open.length > 1 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-medium">{t('choose')}</legend>
              {open.map((c) => (
                <label key={c.id} className="flex items-start gap-3">
                  <input
                    type="radio"
                    name={`voice-command-${groupId}`}
                    value={c.id}
                    checked={chosen === c.id}
                    onChange={() => {
                      setChosen(c.id);
                    }}
                    className="accent-accent mt-1 size-4"
                  />
                  <span className="break-words">
                    <Reading command={c} />
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="break-words">
              {open[0] === undefined ? null : <Reading command={open[0]} />}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={chosen === undefined || pending}>
              {t('confirmCommand')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                discard.run({ id: groupId, entityIds }, onDecided);
              }}
            >
              {t('discard')}
            </Button>
          </div>
          <p role="status" aria-live="polite" className="text-text-muted text-sm empty:hidden">
            {open.length > 1 && chosen === undefined ? t('chooseFirst') : ''}
          </p>
          <FailureMessage failure={confirm.failure ?? discard.failure} />
        </form>
      )}
    </article>
  );
}
