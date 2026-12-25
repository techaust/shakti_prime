'use client';

import type {
  ProjectLeaversVisitsInput,
  ProjectStaffDto,
  VisitsAsRead,
  VisitsInTheWayDto,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { loadProjectStaff } from '../../actions/project-board';
import { assignProject, readProjectLeaversVisits } from '../../actions/projects';
import { formatDate } from '../../screens/format';
import { visitsSeen, visitsShown } from '../../screens/leaving';
import { useAskBefore } from '../leaving/use-facts-asked';
import { asked } from '../screens/asked';
import { useCommand, useQuery } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { FormRefusal } from './changed-meanwhile';
import { useProjectForm } from './use-project-form';

type Person = ProjectStaffDto['people'][number];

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
  project: { entityId: number; id: string; ownerId: string | null; assigneeIds: readonly string[] };
  /** The first people of the company. */
  staff: ProjectStaffDto;
  /** Whoever is on the project now, by name, since the list may not reach them. */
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
  const form = useProjectForm(
    { owner: project.ownerId ?? '', on: [...project.assigneeIds].sort().join(' ') },
    back.href,
  );
  const [list, setList] = useState(staff);
  const [search, setSearch] = useState('');
  const [names, setNames] = useState<ReadonlyMap<string, string>>(
    () => new Map([...chosen, ...staff.people].map((person) => [person.id, person.name])),
  );
  const find = useQuery<ProjectStaffDto>();
  const { load } = find;
  const save = useCommand(assignProject);
  const before = useAskBefore<ProjectLeaversVisitsInput, VisitsInTheWayDto>(
    readProjectLeaversVisits,
    (visits) => visitsShown(visits) === 0,
  );
  const on = new Set(form.values.on === '' ? [] : form.values.on.split(' '));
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
    form.set({ on: [...next].sort().join(' ') });
  }

  /** Whoever the form takes off the project. */
  const off = [...new Set([project.ownerId, ...project.assigneeIds])].filter(
    (id): id is string => id !== null && id !== form.values.owner && !on.has(id),
  );

  function submit() {
    if (save.pending || before.pending) return;
    if (off.length === 0) send(visitsSeen(undefined));
    else {
      before.check({ ...ref, personIds: off }, () => {
        send(visitsSeen(undefined));
      });
    }
  }

  function send(seen: VisitsAsRead) {
    save.run(
      {
        ...ref,
        ownerId: form.values.owner === '' ? null : form.values.owner,
        assigneeIds: [...on],
        // Refused when the people are others by now, with who changed them and whom.
        shown: { ownerId: project.ownerId, assigneeIds: [...project.assigneeIds] },
        seen,
      },
      () => {
        toast.success(t('done'));
        form.done();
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
            project.assigneeIds.includes(person.id),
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
            {form.values.owner !== '' && !names.has(form.values.owner) ? (
              <option value={form.values.owner}>{t('someone')}</option>
            ) : null}
            {[...names].map(([id, person]) => (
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
              label={names.get(id) ?? t('someone')}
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
        <FormRefusal
          failure={before.asked === undefined ? save.failure : undefined}
          fieldName={() => t('manager')}
        />
      </form>
      {before.asked === undefined ? null : (
        <LeaversQuestion
          names={new Intl.ListFormat('en-IN').format(
            off.map((id) => names.get(id) ?? t('someone')),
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
