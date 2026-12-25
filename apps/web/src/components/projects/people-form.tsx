'use client';

import type {
  ProjectLeaversVisitsInput,
  ProjectPeopleAsRead,
  ProjectStaffDto,
  VisitsAsRead,
  VisitsInTheWayDto,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { loadProjectStaff } from '../../actions/project-board';
import { assignProject, readProjectLeaversVisits } from '../../actions/projects';
import { formatDate } from '../../screens/format';
import { visitsSeen, visitsShown } from '../../screens/leaving';
import { useAskBefore } from '../leaving/use-facts-asked';
import { asked } from '../screens/asked';
import { useAsRead } from '../screens/use-as-read';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { useProjectForm, type Follow } from './use-project-form';

type Person = ProjectStaffDto['people'][number];
/** The form's own answers: the manager, and who is on it, by their ids in order. */
interface Chosen extends Record<string, unknown> {
  owner: string;
  on: string;
}

const idsOf = (on: string) => (on === '' ? [] : on.split(' '));
const joined = (ids: Iterable<string>) => [...ids].sort().join(' ');

/** Whom a colleague put on or took off is on or off, but for those the person ticked here. */
const follow: Follow<Chosen> = (values, was, now) => {
  const [mine, before] = [idsOf(values.on), idsOf(was.on)];
  const added = mine.filter((id) => !before.includes(id));
  const taken = before.filter((id) => !mine.includes(id));
  const on = new Set([...idsOf(now.on), ...added]);
  return {
    owner: values.owner === was.owner ? now.owner : values.owner,
    on: joined([...on].filter((id) => !taken.includes(id))),
  };
};

const LeaversQuestion = asked(() => import('./leavers-question').then((m) => m.LeaversQuestion));

/** Who works at the site: the list is of them until the search names somebody else. */
const ENGINEER = 'field_engineer';

/** How long the search waits after the last letter. */
const SEARCH_MS = 300;

/**
 * People on the project (docs/runs/phase7/vs-projects.md, point 15): its manager, and who works
 * on it: the engineers and whoever is on it already, each with their role, how many projects they are on now, and whether
 * they are away on the day of the next visit. The search finds anyone of the company. Taking off
 * somebody booked on a visit of the project asks first, naming it.
 */
export function PeopleForm({
  project,
  staff,
  chosen,
  roles,
  name,
  back,
  plans,
}: {
  project: { entityId: number; id: string };
  /** The first people of the company, and who is on the project now. */
  staff: ProjectStaffDto;
  /** Whoever is on the project now, as its page names them: the list may not reach them. */
  chosen: readonly { id: string; name: string }[];
  /** Each role's name, by its key. */
  roles: Readonly<Record<string, string>>;
  /** The customer and village, as the page names the project. */
  name: string;
  back: PageBack;
  /** The reader plans visits, and so may give them to somebody else. */
  plans: boolean;
}) {
  const t = useTranslations('projects.people');
  const goBack = useTranslations('projects')('goBack');
  const save = useCommand(assignProject);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(
    () => new Map([...chosen, ...staff.people].map((person) => [person.id, person.name])),
  );
  const called = ({ id, name: now }: { id: string; name: string | null }) =>
    now ?? names.get(id) ?? t('someone');
  // The question itself says that its visits changed; the form says every other refusal.
  const [refused, setRefused] = useState<CommandFailure>();
  const { seen, changed, otherFailure } = useAsRead<ProjectPeopleAsRead>(staff.now, refused, {
    owner: { label: t('manager'), show: (owner) => owner && called(owner) },
    people: {
      label: t('on'),
      show: (people) => (people.length === 0 ? t('nobody') : people.map(called).join(', ')),
    },
  });
  const form = useProjectForm<Chosen>(
    { owner: seen.owner?.id ?? '', on: joined(seen.people.map((person) => person.id)) },
    back.href,
    follow,
  );
  const [list, setList] = useState(staff);
  const [search, setSearch] = useState('');
  const find = useQuery<ProjectStaffDto>();
  const { load } = find;
  const before = useAskBefore<ProjectLeaversVisitsInput, VisitsInTheWayDto>(
    readProjectLeaversVisits,
    (visits) => visitsShown(visits) === 0,
  );
  const on = new Set(idsOf(form.values.on));
  // With whoever a colleague put on it since, whom no list may have named.
  const known = new Map(names);
  for (const person of [seen.owner, ...seen.people]) {
    if (person !== null && !known.has(person.id) && person.name !== null) {
      known.set(person.id, person.name);
    }
  }
  const ref = { entityId: project.entityId, projectId: project.id };
  const searched = useRef('');

  useEffect(() => {
    const q = search.trim();
    if (q === searched.current) return;
    const timer = setTimeout(() => {
      searched.current = q;
      load(
        () =>
          loadProjectStaff({
            entityId: project.entityId,
            projectId: project.id,
            ...(q === '' ? {} : { q }),
          }),
        (found) => {
          setList(found);
          setNames((now) => new Map([...now, ...found.people.map((p) => [p.id, p.name] as const)]));
        },
      );
    }, SEARCH_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [search, load, project.entityId, project.id]);

  function toggle(id: string, yes: boolean) {
    const next = new Set(on);
    if (yes) next.add(id);
    else next.delete(id);
    form.set({ on: joined(next) });
  }

  /** Whoever the form takes off the project. */
  const off = [
    ...new Set(
      [seen.owner, ...seen.people].flatMap((person) => (person === null ? [] : person.id)),
    ),
  ].filter((id) => id !== form.values.owner && !on.has(id));

  function submit() {
    if (save.pending || before.pending) return;
    if (off.length === 0) send(visitsSeen(undefined));
    else {
      before.check({ ...ref, personIds: off }, () => {
        send(visitsSeen(undefined));
      });
    }
  }

  function send(visits: VisitsAsRead) {
    save.run(
      {
        ...ref,
        ownerId: form.values.owner === '' ? null : form.values.owner,
        assigneeIds: [...on],
        seen,
        visits,
      },
      () => {
        toast.success(t('done'));
        form.done();
      },
      {
        onFailed: (failure) => {
          if (failure.error === 'visits_of_project') return;
          setRefused(failure);
          before.close();
        },
      },
    );
  }

  const about = (person: Person) =>
    [
      t('about', { role: roles[person.roleKey] ?? person.roleKey, count: person.projects }),
      person.away === true && list.visitDay !== null
        ? t('away', { date: formatDate(list.visitDay) })
        : undefined,
    ]
      .filter((words) => words !== undefined)
      .join(' ');
  const searching = search.trim() !== '';
  const engineers = list.people.some((person) => person.roleKey === ENGINEER);
  const shown =
    searching || !engineers
      ? list.people
      : list.people.filter(
          (person) =>
            person.roleKey === ENGINEER ||
            on.has(person.id) ||
            seen.people.some(({ id }) => id === person.id),
        );
  const listed = new Set(shown.map((person) => person.id));
  const elsewhere = [...on].filter((id) => !listed.has(id));
  return (
    <FormPage
      title={t('title')}
      description={t('intro', { name })}
      back={back}
      changes={form.changes}
      cancel={
        <Button variant="secondary" onClick={form.leave}>
          {goBack}
        </Button>
      }
      save={
        <Button pending={save.pending || before.pending} onClick={submit}>
          {t('save')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field id="project-owner" label={t('manager')}>
          <Select
            value={form.values.owner}
            onChange={(event) => {
              form.set({ owner: event.target.value });
            }}
          >
            <option value="">{t('nobody')}</option>
            {/* The box never says Nobody of a manager whose name could not be read. */}
            {form.values.owner !== '' && !known.has(form.values.owner) ? (
              <option value={form.values.owner}>{t('someone')}</option>
            ) : null}
            {[...known].map(([id, person]) => (
              <option key={id} value={id}>
                {person}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="project-people-search" label={t('find')} helper={t('findHelper')}>
          <Input
            type="search"
            autoComplete="off"
            maxLength={100}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            onKeyDown={(event) => {
              // Enter ends the search, and does not save the people.
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
        </Field>
        <ActFailure failure={find.failure} />
        <fieldset className="flex flex-col gap-1">
          <legend className="text-h3 mb-2">{t('on')}</legend>
          {elsewhere.map((id) => (
            <CheckField
              key={id}
              label={known.get(id) ?? t('someone')}
              checked
              onChange={() => {
                toggle(id, false);
              }}
            />
          ))}
          {shown.map((person) => (
            <div key={person.id} className="border-border border-b py-1.5">
              <CheckField
                label={person.name}
                detail={about(person)}
                checked={on.has(person.id)}
                onChange={(event) => {
                  toggle(person.id, event.target.checked);
                }}
              />
            </div>
          ))}
        </fieldset>
        <p role="status" className="text-text-muted">
          {shown.length === 0 ? t('none') : searching && list.more ? t('more') : null}
        </p>
        <ActFailure failure={before.failure} />
        {changed === undefined ? null : <ChangedFacts {...changed} />}
        <ActFailure failure={otherFailure} underForm />
      </form>
      {before.asked === undefined ? null : (
        <LeaversQuestion
          names={new Intl.ListFormat('en-IN').format(
            off.map((id) => known.get(id) ?? t('someone')),
          )}
          input={before.asked.input}
          first={before.asked.facts}
          plans={plans}
          pending={save.pending}
          failure={save.failure}
          onClose={before.close}
          onConfirm={send}
        />
      )}
      {form.question}
    </FormPage>
  );
}
