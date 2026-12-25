'use client';

import type {
  ChecklistItem,
  ChecklistItemKind,
  ChecklistsDto,
  ProjectSegment,
} from '@shakti/contracts';
import { Button, Field, Input, Select, toast } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type SyntheticEvent } from 'react';
import { publishChecklist } from '../../actions/project-qc';
import { CHECKLIST_ITEM_KINDS, CHECKLIST_ITEMS_MAX_WEB } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { boundFromTyped } from '../../screens/project-qc';
import { stepKeyFrom } from '../../screens/step-key';
import { FailureMessage } from '../screens/failure';
import { ListWait } from '../screens/list-wait';
import { useCommand } from '../screens/use-command';
import { BUTTONS_UNDER_NAME_ON_PHONE } from './name-row';
import { useStepName } from './use-step-name';

/** An item as the editor holds it: its key once it has one (an item of the version shown). */
interface DraftItem {
  id: number;
  key: string | undefined;
  label: string;
  kind: ChecklistItemKind;
  min: string;
  max: string;
}

const draftOf = (item: ChecklistItem, id: number): DraftItem => ({
  id,
  key: item.key,
  label: item.label,
  kind: item.kind,
  min: item.min === null ? '' : String(item.min),
  max: item.max === null ? '' : String(item.max),
});

/**
 * Settings › Checklists (docs/03-roadmap-appendix/phase4.md §7.3): for one company, each business
 * line's steps with their current quality checklist, and the Executive's new version of a step's
 * checklist. An item kept from the version shown keeps its key; a new one gets a key from its
 * name. A new version applies to the checks filled from then on.
 */
export function ChecklistsScreen({
  entityId,
  initial,
  companies,
}: {
  entityId: number;
  initial: ChecklistsDto;
  companies: Record<number, string>;
}) {
  const t = useTranslations('checklists');
  const projects = useTranslations('projects');
  const stepName = useStepName();
  const router = useRouter();
  const [editing, setEditing] = useState<string | undefined>();
  // While another company's page is on its way, nothing of this one stands under its name.
  const [leaving, startLeaving] = useTransition();
  const ids = Object.keys(companies).map(Number);

  return (
    <div className="flex flex-col gap-6">
      {ids.length > 1 ? (
        <Field id="checklists-company" label={t('company')}>
          <Select
            defaultValue={String(entityId)}
            onChange={(e) => {
              const next = `/settings/checklists?company=${e.currentTarget.value}` as Route;
              startLeaving(() => {
                router.push(next);
              });
            }}
          >
            {ids.map((id) => (
              <option key={id} value={id}>
                {companies[id]}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {leaving ? <ListWait /> : null}
      {(leaving ? [] : initial.segments).map((s) => (
        <section
          key={s.segment}
          aria-labelledby={`checklists-${s.segment}`}
          className="flex flex-col gap-3"
        >
          <h2 id={`checklists-${s.segment}`} className="text-h3">
            {projects(`segments.${s.segment}`)}
          </h2>
          {s.steps.map((step) => {
            const id = `${s.segment}/${step.key}`;
            const name = stepName(step);
            return (
              <article
                key={id}
                aria-label={name}
                className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="font-medium">{name}</h3>
                    <p className="text-text-muted text-sm">
                      {step.current === null
                        ? t('none')
                        : t('version', {
                            version: step.current.version,
                            date: formatDate(step.current.publishedAt),
                          })}
                    </p>
                  </div>
                  {editing === id ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditing(id);
                      }}
                    >
                      {t('edit')}
                    </Button>
                  )}
                </div>
                {editing === id ? (
                  <ChecklistEditor
                    entityId={entityId}
                    segment={s.segment}
                    stepKey={step.key}
                    title={t('editTitle', {
                      step: name,
                      segment: projects(`segments.${s.segment}`),
                    })}
                    items={step.current?.items ?? []}
                    onDone={() => {
                      setEditing(undefined);
                      toast.success(t('published'));
                      router.refresh();
                    }}
                    onCancel={() => {
                      setEditing(undefined);
                    }}
                  />
                ) : step.current === null ? null : (
                  <ol className="flex list-decimal flex-col gap-1 pl-6">
                    {step.current.items.map((item) => (
                      <li key={item.key}>
                        {item.label}
                        <span className="text-text-muted">{` · ${t(`kinds.${item.kind}`)}`}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}

type Problem = 'labelMissing' | 'boundsWrong';

function ChecklistEditor({
  entityId,
  segment,
  stepKey,
  title,
  items,
  onDone,
  onCancel,
}: {
  entityId: number;
  segment: ProjectSegment;
  stepKey: string;
  title: string;
  items: readonly ChecklistItem[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('checklists');
  const common = useTranslations('common');
  const [rows, setRows] = useState<DraftItem[]>(() => items.map((item, i) => draftOf(item, i)));
  const [nextId, setNextId] = useState(items.length);
  const [problem, setProblem] = useState<Problem | undefined>();
  const { run, pending, failure } = useCommand(publishChecklist);
  const idPrefix = `checklist-${segment}-${stepKey}`;

  const change = (id: number, values: Partial<DraftItem>) => {
    setRows((now) => now.map((r) => (r.id === id ? { ...r, ...values } : r)));
  };

  function move(index: number, by: -1 | 1) {
    setRows((now) => {
      const to = index + by;
      if (to < 0 || to >= now.length) return now;
      const copy = [...now];
      const [row] = copy.splice(index, 1);
      if (row !== undefined) copy.splice(to, 0, row);
      return copy;
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    if (rows.some((r) => r.label.trim() === '')) {
      setProblem('labelMissing');
      return;
    }
    const taken = new Set(rows.flatMap((r) => (r.key === undefined ? [] : [r.key])));
    const published: ChecklistItem[] = [];
    for (const r of rows) {
      const min = r.kind === 'number' ? boundFromTyped(r.min) : null;
      const max = r.kind === 'number' ? boundFromTyped(r.max) : null;
      if (min === undefined || max === undefined || (min !== null && max !== null && min > max)) {
        setProblem('boundsWrong');
        return;
      }
      let key = r.key;
      if (key === undefined) {
        key = stepKeyFrom(r.label, taken);
        taken.add(key);
      }
      published.push({ key, label: r.label.trim(), kind: r.kind, min, max });
    }
    setProblem(undefined);
    run({ entityId, segment, stepKey, items: published }, onDone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" aria-label={title} noValidate>
      <p className="text-text-muted text-sm">{t('editIntro')}</p>
      <ol className="flex flex-col gap-4">
        {rows.map((row, index) => (
          <li key={row.id} className="border-border flex flex-col gap-3 rounded-md border p-3">
            <Field
              id={`${idPrefix}-${String(row.id)}`}
              className={BUTTONS_UNDER_NAME_ON_PHONE}
              label={t('itemLabel', { number: index + 1 })}
              actions={
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={index === 0}
                    onClick={() => {
                      move(index, -1);
                    }}
                  >
                    {t('moveUp')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={index === rows.length - 1}
                    onClick={() => {
                      move(index, 1);
                    }}
                  >
                    {t('moveDown')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setRows((now) => now.filter((r) => r.id !== row.id));
                    }}
                  >
                    {t('remove')}
                  </Button>
                </>
              }
            >
              <Input
                value={row.label}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => {
                  change(row.id, { label: e.currentTarget.value });
                }}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field id={`${idPrefix}-${String(row.id)}-kind`} label={t('kind')}>
                <Select
                  value={row.kind}
                  onChange={(e) => {
                    change(row.id, { kind: e.currentTarget.value as ChecklistItemKind });
                  }}
                >
                  {CHECKLIST_ITEM_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`kinds.${k}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              {row.kind === 'number' ? (
                <>
                  <Field
                    id={`${idPrefix}-${String(row.id)}-min`}
                    label={t('min')}
                    helper={t('boundHelper')}
                  >
                    <Input
                      value={row.min}
                      inputMode="decimal"
                      autoComplete="off"
                      onChange={(e) => {
                        change(row.id, { min: e.currentTarget.value });
                      }}
                    />
                  </Field>
                  <Field
                    id={`${idPrefix}-${String(row.id)}-max`}
                    label={t('max')}
                    helper={t('boundHelper')}
                  >
                    <Input
                      value={row.max}
                      inputMode="decimal"
                      autoComplete="off"
                      onChange={(e) => {
                        change(row.id, { max: e.currentTarget.value });
                      }}
                    />
                  </Field>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {rows.length === 0 ? <p className="text-text-muted text-sm">{t('noneNote')}</p> : null}
      {problem === undefined ? null : (
        <p role="alert" className="text-danger text-sm">
          {t(problem)}
        </p>
      )}
      <FailureMessage failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={rows.length >= CHECKLIST_ITEMS_MAX_WEB}
          onClick={() => {
            setRows((now) => [
              ...now,
              { id: nextId, key: undefined, label: '', kind: 'yes_no', min: '', max: '' },
            ]);
            setNextId((n) => n + 1);
          }}
        >
          {t('addItem')}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('publish')}
        </Button>
      </div>
      {rows.length >= CHECKLIST_ITEMS_MAX_WEB ? (
        <p className="text-text-muted text-sm">{t('tooMany')}</p>
      ) : null}
    </form>
  );
}
