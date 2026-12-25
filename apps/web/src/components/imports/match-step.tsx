'use client';

import type { ImportField, ImportTemplateDto, LeadSourceDto } from '@shakti/contracts';
import { Button, Field, Input, Select } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { NotYoursIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { mapImportJob, previewImportJob } from '../../actions/imports';
import { IMPORT_PAST_HEADINGS } from '../../screens/contract-values';
import { formatCount } from '../../screens/format';
import { jobHref } from '../../screens/import-file';
import {
  buildMapInput,
  draftChanges,
  draftForFile,
  fieldOfColumn,
  fittingTemplate,
  IMPORT_FIELDS_BY_KIND,
  initialDraft,
  isDefaultable,
  mappingProblems,
  REQUIRED_COLUMNS,
  withDefault,
  withField,
  type DefaultableField,
  type MappingDraft,
} from '../../screens/import-wizard';
import { ACCOUNT_TYPES, CUSTOMER_LANGUAGES, SITE_TYPES } from '../../screens/lead-form';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { ImportSteps, IMPORTS_PATH } from './import-steps';
import { PrivacyNotes, useJobLine, useReadAgain, type StepProps } from './job-frame';
import { useSentBack } from './sent-back';
import { JobMore } from './job-more';

export interface PipelineChoice {
  key: string;
  name: string;
}

const FORM = 'import-match-form';
/** The shortest name a way of matching is saved under, as `imports.job.map` takes it. */
const NAME_LEAST = 2;

/** A row of the table: a column of the file, or one that was left out as the file was read. */
interface FileColumn {
  name: string;
  /** It held identity numbers, so nothing of it was kept and it cannot be matched. */
  identity: boolean;
}

/**
 * Step two of an import: where each column of the file goes. Every column has a row, so one that
 * goes nowhere is seen, and one with identity numbers says why it stays out. The columns are
 * matched before anyone looks: as an earlier file of the same shape was, or by their headings.
 * Matching and checking the rows are two commands, run one after the other, each with its own
 * idempotency key for this rendered form.
 */
export function MatchStep({
  job,
  kind,
  company,
  templates,
  firstRow,
  pastHeadings,
  pipelines,
  sources,
}: StepProps & {
  templates: ImportTemplateDto[];
  /** What the first row of the file says in each column. */
  firstRow: Record<string, string>;
  /** How many rows have more parts than the headings: they are rows to correct, never added. */
  pastHeadings: number;
  pipelines: PipelineChoice[];
  sources: LeadSourceDto[];
}) {
  const t = useTranslations('imports.map');
  const imports = useTranslations('imports');
  const fields = useTranslations('imports.fields');
  const leads = useTranslations('leads');
  const line = useJobLine();
  const router = useRouter();
  const map = useCommand(mapImportJob);
  const preview = useCommand(previewImportJob);
  const { refresh, pending: reading } = useReadAgain();
  const { note } = useSentBack();
  // What stands past the headings belongs to no column, so it is given no place.
  const own = job.columns.filter((column) => !IMPORT_PAST_HEADINGS.test(column));
  const [start] = useState(() => {
    const fitting = job.mapping === null ? fittingTemplate(templates, own) : undefined;
    return {
      template: job.mapping === null ? fitting?.id : (job.templateId ?? undefined),
      draft:
        fitting === undefined
          ? initialDraft({ ...job, columns: own })
          : draftForFile(fitting.mapping, own),
    };
  });
  const [draft, setDraft] = useState<MappingDraft>(start.draft);
  const [templateId, setTemplateId] = useState(start.template ?? '');
  const [again, setAgain] = useState(false);
  const [name, setName] = useState(() => job.file.name.replace(/\.[^.]+$/, '').slice(0, 80));
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const table = useRef<HTMLDivElement>(null);

  const template = templates.find((x) => x.id === templateId);
  const problems = mappingProblems(draft, kind);
  const missing = REQUIRED_COLUMNS[kind].filter((field) => draft.columns[field] === undefined);
  // A line of business comes from a column or is chosen for every row, so it is asked for as well.
  const stillNeeded: readonly ImportField[] =
    problems.pipelineKey === undefined ? missing : [...missing, 'pipelineKey'];
  const noPlace = own.filter((column) => fieldOfColumn(draft, column) === undefined);
  const notInFile = IMPORT_FIELDS_BY_KIND[kind].filter(
    (field) =>
      draft.columns[field] === undefined &&
      !REQUIRED_COLUMNS[kind].includes(field) &&
      !isDefaultable(field, kind),
  );
  // What must be there comes first.
  const defaultable = IMPORT_FIELDS_BY_KIND[kind]
    .filter((field): field is DefaultableField => isDefaultable(field, kind))
    .toSorted((a, b) => Number(b === 'pipelineKey') - Number(a === 'pipelineKey'));
  const nameWrong = again && name.trim().length < NAME_LEAST;
  // Nothing to save where the file is matched just as an earlier one was.
  const asBefore =
    template !== undefined && draftChanges(draft, draftForFile(template.mapping, own), own) === 0;
  const changes = draftChanges(start.draft, draft, own);
  const guard = useLeaveGuard(changes > 0 && !sent);
  const pending = map.pending || preview.pending || reading;
  const listed = (keys: readonly ImportField[]) => keys.map((field) => fields(field)).join(', ');

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setTried(true);
    if (missing.length > 0) {
      // To the first column that goes nowhere, where the missing one is most likely to be.
      // The table stands beside its cards for a phone, one of them hidden.
      const boxes = [...(table.current?.querySelectorAll('select') ?? [])].filter(
        (box) => box.offsetParent !== null,
      );
      (boxes.find((box) => box.value === '') ?? boxes[0])?.focus();
      return;
    }
    if (problems.pipelineKey !== undefined) {
      document.getElementById('match-every-pipelineKey')?.focus();
      return;
    }
    if (nameWrong) {
      document.getElementById('match-save-as')?.focus();
      return;
    }
    const input = buildMapInput({
      entityId: job.entityId,
      jobId: job.id,
      draft,
      template,
      saveAs: again && !asBefore ? name : '',
      kind,
    });
    map.run(input, () => {
      preview.run({ entityId: job.entityId, jobId: job.id }, () => {
        setSent(true);
        note(false);
        // The address without `?step=columns` shows the step the import now waits at.
        router.replace(jobHref(job));
        refresh();
      });
    });
  }

  function choicesOf(field: DefaultableField): { value: string; label: string }[] {
    switch (field) {
      case 'pipelineKey':
        return pipelines.map((p) => ({ value: p.key, label: p.name }));
      case 'accountType':
        return ACCOUNT_TYPES.map((v) => ({ value: v, label: leads(`accountType.${v}`) }));
      case 'preferredLanguage':
        return CUSTOMER_LANGUAGES.map((v) => ({ value: v, label: leads(`language.${v}`) }));
      case 'siteType':
        return SITE_TYPES.map((v) => ({ value: v, label: leads(`siteType.${v}`) }));
      case 'sourceCode':
        return sources.map((s) => ({ value: s.code, label: s.name }));
    }
  }

  const columns: PlainTableColumn<FileColumn>[] = [
    {
      id: 'column',
      header: t('columns.column'),
      primary: true,
      cell: (column) => <span className="font-semibold break-words">{column.name}</span>,
    },
    {
      id: 'first',
      header: t('columns.first'),
      cell: (column) => {
        const said = (firstRow[column.name] ?? '').trim();
        return (
          <span className="text-text-muted break-words">
            {column.identity ? t('identityFirst') : said === '' ? t('emptyCell') : said}
          </span>
        );
      },
    },
    {
      id: 'field',
      header: t('columns.field'),
      phonePlace: 'own',
      cell: (column) =>
        column.identity ? (
          <span className="flex items-center gap-2">
            <NotYoursIcon aria-hidden className="text-text-muted size-4 shrink-0" />
            {t('identity')}
          </span>
        ) : (
          <GoesInto
            column={column.name}
            draft={draft}
            choices={IMPORT_FIELDS_BY_KIND[kind]}
            needed={REQUIRED_COLUMNS[kind]}
            onChange={(field) => {
              setDraft((d) => withField(d, column.name, field));
            }}
          />
        ),
    },
  ];

  return (
    <FormPage
      title={t('title', { kind })}
      description={line(job, company)}
      back={{ href: IMPORTS_PATH, label: imports('back') }}
      width="detail"
      changes={sent ? 0 : changes}
      failure={<FailureMessage failure={map.failure ?? preview.failure} />}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('submit')}
        </Button>
      }
      {...(job.state === 'uploaded'
        ? {}
        : {
            cancel: (
              <Button asChild variant="secondary">
                <Link href={jobHref(job)}>{t('keep')}</Link>
              </Button>
            ),
          })}
      more={<JobMore job={job} kind={kind} may="yes" items={['discard']} />}
    >
      <ImportSteps state="uploaded" />
      {pastHeadings === 0 ? null : (
        <NoticeBand
          tone="failed"
          title={t('pastHeadings', { count: pastHeadings, shown: formatCount(pastHeadings) })}
          detail={t('pastHeadingsNote')}
        />
      )}
      <form id={FORM} onSubmit={submit} className="flex min-w-0 flex-col gap-6" noValidate>
        {templates.length === 0 ? null : (
          <Field id="match-template" label={t('template')} helper={t('templateHelper')}>
            <Select
              value={templateId}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setTemplateId(id);
                const chosen = templates.find((x) => x.id === id);
                if (chosen !== undefined) setDraft(draftForFile(chosen.mapping, own));
              }}
            >
              <option value="">{t('templateNone')}</option>
              {templates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div ref={table} className="flex min-w-0 flex-col gap-3">
          <p aria-live="polite" className="max-w-form">
            {stillNeeded.length === 0 ? (
              <strong className="font-semibold">{t('allMatched')}</strong>
            ) : (
              <strong className={tried ? 'text-danger font-semibold' : 'font-semibold'}>
                {t('stillNeeded', { fields: listed(stillNeeded) })}
              </strong>
            )}{' '}
            {noPlace.length === 0
              ? null
              : t('noPlace', {
                  count: noPlace.length,
                  shown: formatCount(noPlace.length),
                  columns: noPlace.join(', '),
                })}
          </p>
          <PlainTable
            caption={t('caption')}
            columns={columns}
            rows={[
              ...own.map((column) => ({ name: column, identity: false })),
              ...job.leftOutColumns.map((column) => ({ name: column, identity: true })),
            ]}
            rowKey={(column) => `${column.identity ? 'left' : 'kept'}-${column.name}`}
          />
          {notInFile.length === 0 ? null : (
            <p className="text-text-muted max-w-form">
              {t('notInFile', { fields: listed(notInFile) })}
            </p>
          )}
        </div>

        {defaultable.length === 0 ? null : (
          <Section title={t('everyRow')} note={t('everyRowNote')}>
            <div className="grid gap-4 sm:grid-cols-2">
              {defaultable.map((field) => (
                <Field
                  key={field}
                  id={`match-every-${field}`}
                  label={fields(field)}
                  helper={
                    field === 'pipelineKey' && draft.columns.pipelineKey === undefined
                      ? t('needed')
                      : undefined
                  }
                  error={
                    tried && field === 'pipelineKey' && problems.pipelineKey !== undefined
                      ? t('pipelineRequired')
                      : undefined
                  }
                >
                  <Select
                    value={draft.defaults[field] ?? ''}
                    onChange={(e) => {
                      const value = e.currentTarget.value;
                      setDraft((d) => withDefault(d, field, value));
                    }}
                  >
                    <option value="">
                      {t(
                        field === 'pipelineKey' && draft.columns.pipelineKey === undefined
                          ? 'chooseOne'
                          : 'leaveEmpty',
                      )}
                    </option>
                    {choicesOf(field).map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
          </Section>
        )}

        {asBefore ? null : (
          <div className="flex flex-col gap-3">
            <CheckField
              id="match-again"
              label={t('sameNextTime')}
              checked={again}
              onChange={(e) => {
                setAgain(e.currentTarget.checked);
              }}
            />
            {again ? (
              <Field
                id="match-save-as"
                label={t('saveAs')}
                error={tried && nameWrong ? t('saveAsMissing') : undefined}
              >
                <Input
                  value={name}
                  maxLength={80}
                  autoComplete="off"
                  onChange={(e) => {
                    setName(e.currentTarget.value);
                  }}
                />
              </Field>
            ) : null}
          </div>
        )}
      </form>
      <PrivacyNotes job={job} columnsShown />
      {guard.question}
    </FormPage>
  );
}

/** The detail one column of the file fills, with what choosing it means under the box. */
function GoesInto({
  column,
  draft,
  choices,
  needed,
  onChange,
}: {
  column: string;
  draft: MappingDraft;
  choices: readonly ImportField[];
  needed: readonly ImportField[];
  onChange: (field: ImportField | '') => void;
}) {
  const t = useTranslations('imports.map');
  const fields = useTranslations('imports.fields');
  const field = fieldOfColumn(draft, column);
  const note =
    field === undefined ? t('unmatched') : needed.includes(field) ? t('needed') : undefined;
  return (
    <span className="flex w-full min-w-0 flex-col gap-1 md:max-w-72">
      <Select
        value={field ?? ''}
        aria-label={t('fieldOf', { column })}
        onChange={(e) => {
          onChange(e.currentTarget.value as ImportField | '');
        }}
      >
        <option value="">{t('choose')}</option>
        {choices.map((choice) => {
          const from = draft.columns[choice];
          return (
            <option key={choice} value={choice}>
              {from === undefined || from === column
                ? fields(choice)
                : t('taken', { field: fields(choice), column: from })}
            </option>
          );
        })}
      </Select>
      {note === undefined ? null : (
        <span
          className={
            field === undefined ? 'text-warning text-caption' : 'text-text-muted text-caption'
          }
        >
          {note}
        </span>
      )}
    </span>
  );
}
