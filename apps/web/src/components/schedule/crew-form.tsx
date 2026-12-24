'use client';

import type { CrewDto, ScheduleConflictDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { CloseIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { saveCrew } from '../../actions/schedule';
import { seenAwayIn } from '../../screens/schedule';
import { ActFailure } from '../projects/act-failure';
import { ActQuestion } from '../projects/act-question';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { PageMore } from '../shell/page-more';
import { ConflictList } from './conflict-list';
import { usePageForm } from './use-page-form';

const NAME_MAX = 60;
const REASON_MAX = 300;

type SavedCrew = Pick<CrewDto, 'id' | 'name' | 'leadId' | 'memberIds'>;

/**
 * A crew: its name, who leads it and who is in it. Somebody who joins and has a visit at the same
 * time as the crew is named by the answer, and the reason is then asked.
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
  people: readonly { id: string; name: string }[];
  back: PageBack;
}) {
  const t = useTranslations('schedule.crews');
  const goBack = useTranslations('projects')('goBack');
  const save = useCommand(saveCrew);
  const { fieldError, formFailure } = useFieldFailure(save.failure, [
    'name',
    'leadId',
    'memberIds',
  ]);
  const form = usePageForm({
    name: crew?.name ?? '',
    lead: crew?.leadId ?? '',
    members: [...(crew?.memberIds ?? [])].sort(),
    reason: '',
  });
  const { values } = form;
  const names = Object.fromEntries(people.map((person) => [person.id, person.name]));
  const [wrong, setWrong] = useState<'name' | 'lead' | undefined>();
  // Someone who joins has a visit or is away when the crew has a visit: saved only with a reason.
  const [clashes, setClashes] = useState<readonly ScheduleConflictDto[]>([]);
  const clashing = clashes.length > 0;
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
        seenAway: seenAwayIn(clashes),
      },
      () => {
        toast.success(t('saved'));
        form.done(back.href);
      },
      {
        onFailed: ({ conflicts }) => {
          if (conflicts !== undefined) setClashes(conflicts);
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
          error={wrong === 'lead' ? t('leadMissing') : fieldError('leadId')}
        >
          <Select
            value={values.lead}
            onChange={(event) => {
              set({ lead: event.currentTarget.value });
            }}
          >
            <option value="">{t('leadChoose')}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset className="flex min-w-0 flex-col">
          <legend className="mb-1 font-medium">{t('members')}</legend>
          {people.map((person) => {
            const leads = person.id === values.lead;
            return (
              <CheckField
                key={person.id}
                label={person.name}
                {...(leads ? { detail: t('leadAlways') } : {})}
                checked={leads || values.members.includes(person.id)}
                disabled={leads}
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
        <ConflictList of="crew" conflicts={clashes} names={names} />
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

/** Under More: the crew leaves the board, and its visits stay as they are. */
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
  const [asking, setAsking] = useState(false);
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
      {asking ? (
        <ActQuestion
          open
          onOpenChange={setAsking}
          returnFocusTo={() => [place.current?.querySelector('button')]}
          action={saveCrew}
          input={() => ({
            entityId,
            crewId: crew.id,
            name: crew.name,
            leadId: crew.leadId,
            memberIds: crew.memberIds,
            archived: true,
            overrideReason: null,
          })}
          title={t('archiveAsk.title', { crew: crew.name })}
          detail={t('archiveAsk.detail')}
          serious
          confirmLabel={t('archiveAsk.submit')}
          done={t('archiveAsk.done')}
          onDone={() => {
            router.push(back.href);
          }}
        />
      ) : null}
    </span>
  );
}
