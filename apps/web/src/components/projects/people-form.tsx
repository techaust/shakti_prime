'use client';

import type { ProjectStaffDto } from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { loadProjectStaff } from '../../actions/project-board';
import { assignProject } from '../../actions/projects';
import { formatDate } from '../../screens/format';
import { useCommand, useQuery } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { FormRefusal } from './changed-meanwhile';
import { useProjectForm } from './use-project-form';

const FORM = 'project-people';

type Person = ProjectStaffDto['people'][number];

/** Who works at the site: the list is of them until the search names somebody else. */
const ENGINEER = 'field_engineer';

/** How long the search waits after the last letter. */
const SEARCH_MS = 300;

/**
 * People on the project (docs/runs/phase7/vs-projects.md, point 15): its manager, and who works
 * on it: the engineers and whoever is on it already, each with their role, how many projects they are on now, and whether
 * they are away on the day of the next visit. The search finds anyone of the company.
 */
export function PeopleForm({
  project,
  staff,
  chosen,
  roles,
  name,
  back,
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

  function submit() {
    if (save.pending) return;
    save.run(
      {
        ...ref,
        ownerId: form.values.owner === '' ? null : form.values.owner,
        assigneeIds: [...on],
        // Refused when the people are others by now, with who changed them and whom.
        shown: { ownerId: project.ownerId, assigneeIds: [...project.assigneeIds] },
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
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('save')}
        </Button>
      }
    >
      <form
        id={FORM}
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
        <FormRefusal failure={save.failure} fieldName={() => t('manager')} />
      </form>
      {form.question}
    </FormPage>
  );
}
