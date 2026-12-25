'use client';

import type { CrewAsRead, CrewDto, CrewListItemDto, ScheduleConflictDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { CheckField } from '@shakti/ui/checkbox';
import { CloseIcon } from '@shakti/ui/icons';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { saveCrew } from '../../actions/schedule';
import { istDay } from '../../screens/ist';
import { isClash, scheduleHref, seenClashesIn } from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { ActQuestion } from '../projects/act-question';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useAsRead, type AsReadWords } from '../screens/use-as-read';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { PageMore } from '../shell/page-more';
import { ConflictList } from './conflict-list';
import type { Names } from './use-conflict-words';
import { usePageForm } from './use-page-form';

const NAME_MAX = 60;
const REASON_MAX = 300;

type SavedCrew = Pick<
  CrewListItemDto,
  'id' | 'name' | 'leadId' | 'memberIds' | 'members' | 'visitsToCome' | 'nextVisit'
>;

/** What a page showed of a crew, sent with its save: one changed since is told first. */
const crewAsRead = ({ name, leadId, memberIds }: SavedCrew): CrewAsRead => ({
  name,
  leadId,
  memberIds: [...memberIds].sort(),
  archived: false,
});

/** How each fact of a crew is said when a colleague changed it meanwhile. */
function useCrewFacts(names: Names): AsReadWords<CrewAsRead> {
  const t = useTranslations('schedule.crews');
  const someone = useTranslations('schedule')('someone');
  const nameOf = (id: string) => names[id] ?? someone;
  return {
    name: { label: t('name'), show: (name) => name },
    leadId: { label: t('lead'), show: nameOf },
    memberIds: { label: t('members'), show: (ids) => ids.map(nameOf).join(', ') },
    archived: { label: t('place'), show: (off) => t(off ? 'archived' : 'onBoard') },
  };
}

/**
 * A crew: its name, who leads it and who is in it. Somebody who joins and has a visit at the same
 * time as the crew is named by the answer, and the reason is then asked. Somebody who left the company
 * is named and taken off by the next save, and a new lead is asked for when they led it. A member who
 * cannot sign in yet is marked, and stays until somebody takes them off.
 */
export function CrewForm({
  entityId,
  crew,
  people,
  back,
}: {
  entityId: number;
  /** Undefined for a new crew. */
  crew: SavedCrew | undefined;
  /** Those who may be put in it: the company's own people who can go on a visit. */
  people: readonly { id: string; name: string }[];
  back: PageBack;
}) {
  const t = useTranslations('schedule.crews');
  const goBack = useTranslations('projects')('goBack');
  const save = useCommand(saveCrew);
  // The crew the form was opened with, however the page is read again beside it.
  const [opened] = useState(crew);
  const members = opened?.members ?? [];
  const left = members.filter((one) => one.standing === 'left');
  const leftIds = new Set(left.map((one) => one.id));
  const waitingIds = new Set(
    members.filter((one) => one.standing === 'no_sign_in').map((one) => one.id),
  );
  // The crew's own people stand in the list whatever became of them, but whoever left.
  const listed = [
    ...people,
    ...members.filter((one) => !leftIds.has(one.id) && !people.some(({ id }) => id === one.id)),
  ].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  // Nobody who cannot sign in yet comes to lead a crew; one who leads it goes on leading it.
  const leads = listed.filter((one) => !waitingIds.has(one.id) || one.id === opened?.leadId);
  const names = Object.fromEntries([...left, ...listed].map((person) => [person.id, person.name]));
  const [facts] = useState<CrewAsRead>(() =>
    crew === undefined
      ? { name: '', leadId: '', memberIds: [], archived: false }
      : crewAsRead(crew),
  );
  const asRead = useAsRead(facts, save.failure, useCrewFacts(names));
  const { fieldError, formFailure } = useFieldFailure(asRead.otherFailure, [
    'name',
    'leadId',
    'memberIds',
  ]);
  const leadLeft = left.find((one) => one.id === opened?.leadId);
  const form = usePageForm({
    name: opened?.name ?? '',
    lead: leadLeft === undefined ? (opened?.leadId ?? '') : '',
    members: (opened?.memberIds ?? []).filter((id) => !leftIds.has(id)).sort(),
    reason: '',
  });
  const { values } = form;
  const [wrong, setWrong] = useState<'name' | 'lead' | undefined>();
  // Someone who joins has a visit or is away when the crew has a visit: saved only with a reason.
  const [{ clashes, before }, setClashes] = useState<{
    clashes: readonly ScheduleConflictDto[];
    before: readonly ScheduleConflictDto[];
  }>({ clashes: [], before: [] });
  // Leave only asked for is told, and asks for no reason.
  const clashing = clashes.some(isClash);
  const set = (next: Partial<typeof values>) => {
    setWrong(undefined);
    form.set(next);
  };

  function submit() {
    if (save.pending) return;
    const name = values.name.trim();
    const lacks = name === '' ? 'name' : values.lead === '' ? 'lead' : undefined;
    setWrong(lacks);
    if (lacks !== undefined) {
      toFirstWrong();
      return;
    }
    const reason = values.reason.trim();
    save.run(
      {
        entityId,
        crewId: crew?.id ?? null,
        name,
        leadId: values.lead,
        memberIds: [...new Set([values.lead, ...values.members])],
        archived: false,
        overrideReason: clashing && reason !== '' ? reason : null,
        seenClashes: seenClashesIn(clashes),
        ...(crew === undefined ? {} : { seen: asRead.seen }),
      },
      () => {
        toast.success(t('saved'));
        form.done(back.href);
      },
      {
        onFailed: ({ conflicts }) => {
          if (conflicts !== undefined) setClashes({ clashes: conflicts, before: clashes });
        },
      },
    );
  }

  return (
    <FormPage
      title={t(crew === undefined ? 'addTitle' : 'changeTitle')}
      description={crew?.name}
      back={back}
      changes={form.changes}
      more={
        crew === undefined ? undefined : <ArchiveCrew entityId={entityId} crew={crew} back={back} />
      }
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            form.leave(back.href);
          }}
        >
          {goBack}
        </Button>
      }
      save={
        <Button pending={save.pending} onClick={submit}>
          {t('save')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex min-w-0 flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field
          id="crew-name"
          label={t('name')}
          error={wrong === 'name' ? t('nameMissing') : fieldError('name')}
        >
          <Input
            value={values.name}
            maxLength={NAME_MAX}
            onChange={(event) => {
              set({ name: event.currentTarget.value });
            }}
          />
        </Field>
        <Field
          id="crew-lead"
          label={t('lead')}
          helper={t('leadHelper')}
          error={
            wrong !== 'lead'
              ? fieldError('leadId')
              : leadLeft === undefined
                ? t('leadMissing')
                : t('leadGone', { person: leadLeft.name })
          }
        >
          <Select
            value={values.lead}
            onChange={(event) => {
              set({ lead: event.currentTarget.value });
            }}
          >
            <option value="">{t('leadChoose')}</option>
            {leads.map((person) => (
              <option key={person.id} value={person.id}>
                {waitingIds.has(person.id)
                  ? t('leadNoSignIn', { person: person.name })
                  : person.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="flex min-w-0 flex-col">
          <legend className="mb-1 font-medium">{t('members')}</legend>
          {left.map((one) => (
            <p key={one.id} className="text-text-muted py-1 [overflow-wrap:anywhere]">
              {t('gone', { person: one.name })}
            </p>
          ))}
          {listed.map((person) => {
            const leading = person.id === values.lead;
            const waiting = waitingIds.has(person.id);
            const detail = waiting
              ? t(leading ? 'leadAlwaysNoSignIn' : 'noSignIn')
              : leading
                ? t('leadAlways')
                : undefined;
            return (
              <CheckField
                key={person.id}
                label={person.name}
                {...(detail === undefined ? {} : { detail })}
                checked={leading || values.members.includes(person.id)}
                disabled={leading}
                onChange={(event) => {
                  const others = values.members.filter((id) => id !== person.id);
                  set({
                    members: event.currentTarget.checked ? [...others, person.id].sort() : others,
                  });
                }}
              />
            );
          })}
        </fieldset>
        <ConflictList of="crew" conflicts={clashes} before={before} names={names} />
        {asRead.changed === undefined ? null : <ChangedFacts {...asRead.changed} />}
        <ActFailure failure={formFailure} />
        {clashing ? (
          <Field id="crew-reason" label={t('clashReason')} helper={t('clashReasonHelper')}>
            <Textarea
              rows={3}
              maxLength={REASON_MAX}
              value={values.reason}
              onChange={(event) => {
                set({ reason: event.currentTarget.value });
              }}
            />
          </Field>
        ) : null}
        <button type="submit" hidden />
      </form>
      {form.question}
    </FormPage>
  );
}

/** Under More: the crew leaves the board, once it has no visit still to come. */
function ArchiveCrew({
  entityId,
  crew,
  back,
}: {
  entityId: number;
  crew: SavedCrew;
  back: PageBack;
}) {
  const t = useTranslations('schedule.crews');
  const router = useRouter();
  const place = useRef<HTMLSpanElement>(null);
  const goBack = useTranslations('projects')('goBack');
  const failed = useTranslations('common')('openFailed');
  const [asking, setAsking] = useState(false);
  const toMenu = () => [place.current?.querySelector('button')];
  return (
    <span ref={place} className="contents">
      <PageMore
        label={t('more', { crew: crew.name })}
        items={[
          {
            id: 'archive',
            label: t('archive'),
            icon: <CloseIcon />,
            serious: true,
            onSelect: () => {
              setAsking(true);
            },
          },
        ]}
      />
      {!asking ? null : crew.visitsToCome > 0 && crew.nextVisit !== null ? (
        <Question
          open
          onOpenChange={setAsking}
          returnFocusTo={toMenu}
          title={t('archiveAsk.visitsTitle', { crew: crew.name })}
          detail={t('archiveAsk.visits', { count: crew.visitsToCome })}
          confirmLabel={t('archiveAsk.seeVisits')}
          keepLabel={goBack}
          failed={failed}
          onConfirm={() => {
            if (crew.nextVisit === null) return;
            const day = istDay(new Date(crew.nextVisit.startsAt));
            router.push(scheduleHref({ entityId, tab: 'week', day, who: 'crews' }));
          }}
        />
      ) : (
        <ArchiveQuestion
          entityId={entityId}
          crew={crew}
          onClose={() => {
            setAsking(false);
          }}
          returnFocusTo={toMenu}
          onDone={() => {
            router.push(back.href);
          }}
        />
      )}
    </span>
  );
}

/** The question before a crew is archived, mounted as it opens: one changed since is told first. */
function ArchiveQuestion({
  entityId,
  crew,
  onClose,
  returnFocusTo,
  onDone,
}: {
  entityId: number;
  crew: SavedCrew;
  onClose: () => void;
  returnFocusTo: () => readonly (HTMLElement | null | undefined)[];
  onDone: () => void;
}) {
  const t = useTranslations('schedule.crews');
  const [facts] = useState(() => crewAsRead(crew));
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  const names = Object.fromEntries(crew.members.map((one) => [one.id, one.name]));
  const { seen, changed } = useAsRead(facts, failure, useCrewFacts(names));
  return (
    <ActQuestion<CrewDto, Parameters<typeof saveCrew>[0]>
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      returnFocusTo={returnFocusTo}
      onFailed={setFailure}
      changed={changed}
      action={saveCrew}
      // What was read last goes back as it is, so that archiving changes nothing else of the crew.
      input={() => ({
        entityId,
        crewId: crew.id,
        name: seen.name,
        leadId: seen.leadId,
        memberIds: seen.memberIds,
        archived: true,
        overrideReason: null,
        seen,
      })}
      title={t('archiveAsk.title', { crew: crew.name })}
      detail={t('archiveAsk.detail')}
      serious
      confirmLabel={t('archiveAsk.submit')}
      done={t('archiveAsk.done')}
      onDone={onDone}
    />
  );
}
