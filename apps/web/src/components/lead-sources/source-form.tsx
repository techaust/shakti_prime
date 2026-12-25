'use client';

import type {
  ConsentChannel,
  ConsentPurpose,
  IngestFieldTarget,
  IngestSourceDto,
  IngestSourceProvider,
} from '@shakti/contracts';
import { Button, Field, Input, Select, StatusBadge, toast } from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode, type SyntheticEvent } from 'react';
import { archiveIngestSource, setIngestSource } from '../../actions/lead-sources';
import {
  CONSENT_CHANNELS,
  CONSENT_PURPOSES,
  INGEST_FIELD_TARGETS,
  INGEST_SOURCE_PROVIDERS,
} from '../../screens/contract-values';
import {
  externalIdLabel,
  fieldMapOf,
  mapIsComplete,
  type openedSource,
  sourceChanges,
  sourceDraft,
  sourceInput,
  type SourceDraft,
  type SourceState,
} from '../../screens/lead-sources';
import { settingHref } from '../../screens/setting-address';
import type { ConfirmCommand as ConfirmCommandType } from '../screens/confirm-dialog';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormFailure } from '../settings-work/form-failure';
import { PageLink } from '../settings-work/page-link';
import { useSettingForm } from '../settings-work/use-setting-form';
import { FormPage } from '../shell/form-page';
import { PageMore } from '../shell/page-more';
import { UncopiedKey } from './uncopied-key';
import { tellWaited, WaitedLeads } from './waited-leads';

/** The question before a form is disconnected, fetched when it is first asked. */
const ConfirmCommand = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmCommand),
  { loading: () => null },
) as typeof ConfirmCommandType;

const FORM = 'source-form';
const BOXES = [
  'externalId',
  'name',
  'pipelineId',
  'fieldMap',
  'pageToken',
  'consent.questionKey',
  'consent.textVersion',
  'consent.channels',
];

/**
 * A lead form, Page or website of a company, connected or changed (`crm.source.set`): its name,
 * where its leads go, how each of its questions is matched (the questions of its newest lead come
 * first, so the map is set from what the form really asks), its consent question, and a Facebook
 * form's Page access key, which is sealed when saved and never shown again. Its keys stand under it.
 * Leads that had waited for the form come in as it is saved, and its page says how many did.
 */
export function SourceForm({
  entityId,
  company,
  source,
  state,
  lines,
  back,
  children,
}: {
  entityId: number;
  company: string;
  /** Undefined for a new one. */
  source: IngestSourceDto | undefined;
  /** How it stands now; undefined for a new one. */
  state: SourceState | undefined;
  /** The business lines its leads can go to. */
  lines: readonly { id: string; name: string }[];
  /** The company's list. */
  back: Route;
  /** What else the page holds of the source: its keys. */
  children?: ReactNode;
}) {
  const t = useTranslations('leadSources');
  const shared = useTranslations('settingsWork');
  const router = useRouter();
  const [opened] = useState(() => sourceDraft(source, lines[0]?.id ?? ''));
  // A key of this website that was made and not copied: it is never shown again.
  const [uncopied, setUncopied] = useState(false);
  const { form, change, changes, question, saved } = useSettingForm<SourceDraft>({
    opened,
    changesOf: sourceChanges,
    back,
    held: uncopied ? { title: t('keyLeaveTitle'), body: t('keyLeaveBody') } : undefined,
  });
  // The source as it was read, or last saved: what the save is compared with.
  const [shown, setShown] = useState(source);
  const save = useCommand(setIngestSource);
  const { fieldError, formFailure } = useFieldFailure(save.failure, BOXES);
  const [asking, setAsking] = useState(false);
  const id = useId();
  // A website sends fixed details, which nobody matches.
  const complete = form.provider === 'website' || mapIsComplete(fieldMapOf(form.rows));
  const set = (patch: Partial<SourceDraft>) => {
    change((f) => ({ ...f, ...patch }));
  };

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending) return;
    if (source !== undefined && changes === 0) {
      toast(shared('nothingToSave'));
      return;
    }
    save.run(sourceInput(entityId, shown, form), ({ source: answer, waiting }) => {
      if (shown !== undefined) setShown(answer);
      const stored = { ...form, externalId: answer.externalId, pageToken: '' };
      if (waiting !== null) tellWaited({ source: answer, waiting });
      saved(form, stored, t('saved', { name: answer.name }), {
        // A website needs a key next, and what was typed since belongs to what now exists. Where
        // leads had waited for a form, its own page says what became of them, and asks for what
        // still holds one up beside the questions those leads brought.
        ...(waiting !== null || (source === undefined && answer.provider === 'website')
          ? {
              to: settingHref('/settings/lead-sources/edit', {
                company: entityId,
                source: answer.id,
              }),
            }
          : {}),
      });
      if (waiting !== null && source !== undefined) router.refresh();
    });
  }

  const fieldMapError = fieldError('fieldMap');
  return (
    <FormPage
      title={source === undefined ? t('addSource') : source.name}
      description={t('ofCompany', { company })}
      back={{ href: back, label: t('title') }}
      badge={
        state === undefined ? null : (
          <StatusBadge tone={state === 'connected' ? 'success' : 'warning'}>
            {t(`state.${state}`)}
          </StatusBadge>
        )
      }
      changes={changes}
      cancel={
        <Button variant="secondary" asChild>
          <PageLink href={back}>{shared('cancel')}</PageLink>
        </Button>
      }
      failure={
        <FormFailure
          failure={formFailure}
          setting="source"
          fieldName={(field) => t(`setting.${field as keyof ReturnType<typeof openedSource>}`)}
        />
      }
      save={
        <Button type="submit" form={FORM} pending={save.pending}>
          {t('save')}
        </Button>
      }
      more={
        source === undefined ? null : (
          <PageMore
            label={t('moreFor', { name: source.name })}
            items={[
              {
                id: 'disconnect',
                label: t('disconnect'),
                serious: true,
                onSelect: () => {
                  setAsking(true);
                },
              },
            ]}
          />
        )
      }
    >
      <WaitedLeads sourceId={source?.id} />
      <form id={FORM} onSubmit={submit} noValidate className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          {source === undefined ? (
            <Field id={`${id}-provider`} label={t('kind')}>
              <Select
                value={form.provider}
                onChange={(event) => {
                  set({ provider: event.target.value as IngestSourceProvider });
                }}
              >
                {INGEST_SOURCE_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {t(`provider.${p}`)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            id={`${id}-external`}
            label={t(externalIdLabel(form.provider))}
            helper={
              source !== undefined
                ? t('fixed')
                : externalIdLabel(form.provider) === 'siteHost'
                  ? t('siteHostHelper')
                  : t('formIdHelper')
            }
            error={fieldError('externalId')}
          >
            <Input
              value={form.externalId}
              readOnly={source !== undefined}
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                set({ externalId: event.target.value });
              }}
            />
          </Field>
          <Field id={`${id}-name`} label={t('name')} error={fieldError('name')}>
            <Input
              value={form.name}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => {
                set({ name: event.target.value });
              }}
            />
          </Field>
          <Field
            id={`${id}-pipeline`}
            label={t('pipeline')}
            helper={t(form.provider === 'website' ? 'sitePipelineHelper' : 'pipelineHelper')}
            error={fieldError('pipelineId')}
          >
            <Select
              value={form.pipelineId}
              onChange={(event) => {
                set({ pipelineId: event.target.value });
              }}
            >
              {lines.map((line) => (
                <option key={line.id} value={line.id}>
                  {line.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Section title={t('questions')}>
          <p className="text-text-muted">
            {form.provider === 'website'
              ? t('siteQuestions')
              : (source?.lastQuestions.length ?? 0) === 0
                ? t('noQuestionsYet')
                : t('questionsIntro')}
          </p>
          {complete ? null : (
            <p role="status" className="text-warning font-medium">
              {t('incomplete')}
            </p>
          )}
          <div className="flex flex-col gap-4">
            {form.rows.map((row, index) => (
              <Field
                key={row.key}
                id={`${id}-q-${String(index)}`}
                label={row.label === null ? row.key : `${row.label} (${row.key})`}
              >
                <Select
                  value={row.target}
                  onChange={(event) => {
                    const target = event.target.value as IngestFieldTarget | '';
                    change((f) => ({
                      ...f,
                      rows: f.rows.map((r) => (r.key === row.key ? { ...r, target } : r)),
                    }));
                  }}
                >
                  <option value="">{t('targets.none')}</option>
                  {INGEST_FIELD_TARGETS.map((target) => (
                    <option key={target} value={target}>
                      {t(`targets.${target}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            ))}
            {fieldMapError === undefined ? null : (
              <p id={`${id}-add-map-error`} className="text-danger">
                {fieldMapError}
              </p>
            )}
            <AddQuestion
              onAdd={(key) => {
                change((f) =>
                  f.rows.some((r) => r.key === key)
                    ? f
                    : { ...f, rows: [...f.rows, { key, label: null, target: '' }] },
                );
              }}
            />
          </div>
        </Section>

        <Section title={t('consent')}>
          <div className="flex flex-col gap-4">
            <Field
              id={`${id}-consent-key`}
              label={t('consentKey')}
              helper={t('consentKeyHelper')}
              error={fieldError('consent.questionKey')}
            >
              <Select
                value={form.consentKey}
                onChange={(event) => {
                  set({ consentKey: event.target.value });
                }}
              >
                <option value="">{t('noConsent')}</option>
                {form.rows.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label ?? r.key}
                  </option>
                ))}
              </Select>
            </Field>
            {form.consentKey === '' ? null : (
              <>
                <Field
                  id={`${id}-consent-version`}
                  label={t('consentVersion')}
                  helper={t('consentVersionHelper')}
                  error={fieldError('consent.textVersion')}
                >
                  <Input
                    value={form.textVersion}
                    maxLength={60}
                    autoComplete="off"
                    onChange={(event) => {
                      set({ textVersion: event.target.value });
                    }}
                  />
                </Field>
                <fieldset>
                  <legend className="text-text-muted mb-1 font-medium">
                    {t('consentChannels')}
                  </legend>
                  <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-4">
                    {CONSENT_CHANNELS.map((channel) => (
                      <CheckField
                        key={channel}
                        label={t(`channels.${channel}`)}
                        checked={form.channels.includes(channel)}
                        onChange={(event) => {
                          const on = event.target.checked;
                          change((f) => ({ ...f, channels: withChannel(f.channels, channel, on) }));
                        }}
                      />
                    ))}
                  </div>
                  {fieldError('consent.channels') === undefined ? null : (
                    <p className="text-danger">{fieldError('consent.channels')}</p>
                  )}
                </fieldset>
                <Field id={`${id}-consent-purpose`} label={t('consentPurpose')}>
                  <Select
                    value={form.purpose}
                    onChange={(event) => {
                      set({ purpose: event.target.value as ConsentPurpose });
                    }}
                  >
                    {CONSENT_PURPOSES.map((p) => (
                      <option key={p} value={p}>
                        {t(`purposes.${p}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
          </div>
        </Section>

        {form.provider === 'meta_leadgen' ? (
          <Section title={t('pageHeading')}>
            {source === undefined ? null : (
              <p className={source.pageTokenSet ? 'text-text-muted' : 'text-warning font-medium'}>
                {source.pageTokenSet ? t('pageConnected') : t('pageMissing')}
              </p>
            )}
            <Field
              id={`${id}-token`}
              label={t('pageToken')}
              helper={source?.pageTokenSet === true ? t('pageTokenKept') : t('pageTokenHelper')}
              error={fieldError('pageToken')}
            >
              <Input
                type="password"
                value={form.pageToken}
                autoComplete="off"
                spellCheck={false}
                maxLength={1000}
                onChange={(event) => {
                  set({ pageToken: event.target.value });
                }}
              />
            </Field>
          </Section>
        ) : null}
      </form>
      <UncopiedKey value={setUncopied}>{children}</UncopiedKey>
      {asking && source !== undefined ? (
        <ConfirmCommand
          title={t('disconnectTitle', { name: source.name })}
          body={source.provider === 'website' ? t('disconnectSiteBody') : t('disconnectBody')}
          confirm={t('disconnect')}
          action={archiveIngestSource}
          input={{ entityId, sourceId: source.id }}
          returnFocusTo={() => [
            document.querySelector<HTMLElement>('[data-action-bar] button[aria-haspopup="menu"]'),
          ]}
          onDone={() => {
            setAsking(false);
            toast.success(t('disconnected', { name: source.name }));
            router.push(back);
          }}
          onClose={() => {
            setAsking(false);
          }}
        />
      ) : null}
      {question}
    </FormPage>
  );
}

function withChannel(
  channels: readonly ConsentChannel[],
  channel: ConsentChannel,
  on: boolean,
): ConsentChannel[] {
  const others = channels.filter((c) => c !== channel);
  return on ? [...others, channel] : others;
}

/** A question the form asks that no lead has brought yet, typed by its own key. */
function AddQuestion({ onAdd }: { onAdd: (key: string) => void }) {
  const t = useTranslations('leadSources');
  const id = useId();
  const [key, setKey] = useState('');
  const add = () => {
    const trimmed = key.trim();
    if (trimmed === '') return;
    onAdd(trimmed);
    setKey('');
  };
  return (
    <Field
      id={`${id}-add`}
      label={t('addQuestion')}
      helper={t('addQuestionHelper')}
      actions={
        <Button variant="secondary" onClick={add}>
          {t('add')}
        </Button>
      }
    >
      <Input
        value={key}
        maxLength={200}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setKey(event.target.value);
        }}
        onKeyDown={(event) => {
          // Enter adds the question; the form itself is saved with its own button.
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add();
        }}
      />
    </Field>
  );
}
