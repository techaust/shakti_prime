'use client';

import type {
  IngestKeyDto,
  IngestSourceDto,
  IngestSourcesDto,
  PipelineDto,
} from '@shakti/contracts';
import {
  Button,
  EmptyState,
  Field,
  Input,
  Select,
  StatusBadge,
  toast,
  useFocusTargets,
  type FocusTargets,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useId, useRef, useState, type SyntheticEvent } from 'react';
import {
  archiveIngestSource,
  createIngestKey,
  listIngestSources,
  revokeIngestKey,
  type SavedLeadSource,
} from '../../actions/lead-sources';
import { mapIsComplete } from '../../screens/lead-sources';
import { momentValues } from '../date-time';
import type { ConfirmCommand as ConfirmCommandType } from '../screens/confirm-dialog';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { ListWait } from '../screens/list-wait';
import { useCommand } from '../screens/use-command';
import { useScopedList } from '../screens/use-scoped-list';

/** The source form, fetched when an Executive first opens it rather than with the page. */
const SourceDialog = dynamic(() => import('./source-dialog').then((m) => m.SourceDialog));
/** The question before a form is disconnected or a key turned off, fetched when first asked. */
const ConfirmCommand = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmCommand),
  { loading: () => null },
) as typeof ConfirmCommandType;

/**
 * Settings › Lead sources (docs/03-roadmap-appendix/phase2.md §6.2): for one company at a time,
 * the Facebook and Instagram lead forms, Google lead forms and websites connected to it, each with
 * the business line its leads go to, how its questions are matched, its consent question and, for
 * a Facebook form, whether its Page is connected; and the website keys, made (shown once) and
 * turned off here. Disconnecting a form and turning a key off say what stops and ask first. An
 * Executive's screen (`crm.sources.write`).
 */
export function LeadSourcesScreen(props: {
  companies: readonly { id: number; name: string }[];
  pipelines: readonly PipelineDto[];
}) {
  const t = useTranslations('leadSources');
  const first = props.companies[0]?.id;
  if (first === undefined) return <EmptyState message={t('noCompany')} />;
  return <CompanySources {...props} first={first} />;
}

function CompanySources({
  companies,
  pipelines,
  first,
}: {
  companies: readonly { id: number; name: string }[];
  pipelines: readonly PipelineDto[];
  /** The company the screen opens at. */
  first: number;
}) {
  const t = useTranslations('leadSources');
  const pickerId = useId();
  const list = useScopedList<number, IngestSourcesDto>(first, undefined, (company) =>
    listIngestSources({ entityId: company }),
  );
  const { scope: entityId, data } = list;
  const [editing, setEditing] = useState<IngestSourceDto | 'new' | undefined>();
  const [saved, setSaved] = useState<SavedLeadSource | undefined>();
  const focus = useFocusTargets<string>();

  const reload = () => {
    list.reload(entityId);
  };

  const offered = pipelines.filter((p) => p.entityId === null || p.entityId === entityId);
  const pipelineName = (id: string) => pipelines.find((p) => p.id === id)?.name ?? '';

  return (
    <div className="flex flex-col gap-8">
      <Field id={pickerId} label={t('company')}>
        <Select
          value={String(entityId)}
          onChange={(e) => {
            setSaved(undefined);
            list.choose(Number(e.currentTarget.value));
          }}
        >
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>

      {data === undefined ? (
        <ListWait
          failure={list.failure}
          boxId={pickerId}
          onRetry={() => {
            list.choose(entityId);
          }}
        />
      ) : (
        <>
          <section aria-labelledby={`${pickerId}-sources`} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={`${pickerId}-sources`} className="text-h2">
                {t('sourcesHeading')}
              </h2>
              <Button
                ref={focus.ref('new')}
                onClick={() => {
                  setEditing('new');
                }}
              >
                {t('connect')}
              </Button>
            </div>
            <p className="text-text-muted text-sm">{t('sourcesIntro')}</p>
            {/* Kept in the page, so what it says is read out as it comes. */}
            <div role="status">
              {saved?.waiting == null ? null : (
                <WaitingLeads name={saved.source.name} waiting={saved.waiting} />
              )}
            </div>
            <SourceList
              sources={data.sources}
              pipelineName={pipelineName}
              entityId={entityId}
              focus={focus}
              onEdit={setEditing}
              onArchived={reload}
            />
          </section>
          <KeysSection
            entityId={entityId}
            keys={data.keys}
            sites={data.sources.filter((s) => s.provider === 'website' && s.archivedAt === null)}
            onChanged={reload}
          />
        </>
      )}

      {editing === undefined ? null : (
        <SourceDialog
          entityId={entityId}
          source={editing === 'new' ? undefined : editing}
          pipelines={offered}
          closeLabel={t('close')}
          returnFocusTo={() => [focus.get(editing === 'new' ? 'new' : editing.id)]}
          onSaved={(done) => {
            setSaved(done);
            setEditing(undefined);
            reload();
          }}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </div>
  );
}

/** What became of the leads that had waited for the form just saved: how many came in comes first. */
function WaitingLeads({
  name,
  waiting: { cameIn, setAside, causes, waiting },
}: {
  name: string;
  waiting: NonNullable<SavedLeadSource['waiting']>;
}) {
  const t = useTranslations('leadSources.waited');
  return (
    <div className="border-border bg-surface flex flex-col gap-1 rounded-md border px-4 py-3">
      <p className="font-semibold">{t('cameIn', { count: cameIn, name })}</p>
      {setAside === 0 ? null : (
        <p>
          {t('setAside', { count: setAside })}{' '}
          {causes.map((cause) => t(`cause.${cause}`)).join(' ')}
        </p>
      )}
      {waiting === 0 ? null : <p>{t('waiting', { count: waiting })}</p>}
    </div>
  );
}

function SourceList({
  sources,
  pipelineName,
  entityId,
  focus,
  onEdit,
  onArchived,
}: {
  sources: readonly IngestSourceDto[];
  pipelineName: (id: string) => string;
  entityId: number;
  focus: FocusTargets<string>;
  onEdit: (source: IngestSourceDto) => void;
  onArchived: () => void;
}) {
  const t = useTranslations('leadSources');
  const [asking, setAsking] = useState<IngestSourceDto | undefined>();
  const gone = useRef<string | undefined>(undefined);
  const live = sources.filter((s) => s.archivedAt === null);
  if (live.length === 0) return <EmptyState message={t('noSources')} />;
  return (
    <>
      <ul className="divide-border flex flex-col divide-y" aria-label={t('sourcesHeading')}>
        {live.map((s) => {
          const complete = mapIsComplete(s.fieldMap);
          return (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-semibold">{s.name}</span>
                <span className="text-text-muted text-sm">
                  {t(`provider.${s.provider}`)} · {s.externalId} · {pipelineName(s.pipelineId)}
                </span>
                <span className="flex flex-wrap gap-2">
                  <StatusBadge tone={complete ? 'success' : 'warning'}>
                    {complete ? t('matched') : t('notMatched')}
                  </StatusBadge>
                  <StatusBadge tone={s.consent === null ? 'neutral' : 'success'}>
                    {s.consent === null ? t('noConsentQuestion') : t('consentQuestion')}
                  </StatusBadge>
                  {s.provider === 'meta_leadgen' ? (
                    <StatusBadge tone={s.pageTokenSet ? 'success' : 'warning'}>
                      {s.pageTokenSet ? t('pageConnected') : t('pageMissing')}
                    </StatusBadge>
                  ) : null}
                </span>
                <span className="text-text-muted text-sm">
                  {s.lastLeadAt === null
                    ? t('noLeadYet')
                    : t.rich('lastLead', momentValues(s.lastLeadAt))}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  ref={focus.ref(s.id)}
                  aria-label={t('changeLabel', { name: s.name })}
                  onClick={() => {
                    onEdit(s);
                  }}
                >
                  {t('change')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  ref={focus.ref(`${s.id}:off`)}
                  aria-label={t('disconnectLabel', { name: s.name })}
                  onClick={() => {
                    setAsking(s);
                  }}
                >
                  {t('disconnect')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {asking === undefined ? null : (
        <ConfirmCommand
          title={t('disconnectTitle', { name: asking.name })}
          body={asking.provider === 'website' ? t('disconnectSiteBody') : t('disconnectBody')}
          confirm={t('disconnect')}
          action={archiveIngestSource}
          input={{ entityId, sourceId: asking.id }}
          // A form just disconnected is on its way out of the list, and its button with it.
          returnFocusTo={() => [
            gone.current === asking.id ? [] : focus.get(`${asking.id}:off`),
            focus.get('new'),
          ]}
          onDone={() => {
            gone.current = asking.id;
            setAsking(undefined);
            toast.success(t('disconnected', { name: asking.name }));
            onArchived();
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </>
  );
}

function KeysSection({
  entityId,
  keys,
  sites,
  onChanged,
}: {
  entityId: number;
  keys: readonly IngestKeyDto[];
  /** The company's connected websites, one of which a new key may be for. */
  sites: readonly IngestSourceDto[];
  onChanged: () => void;
}) {
  const t = useTranslations('leadSources');
  const id = useId();
  const make = useCommand(createIngestKey, `key:${String(entityId)}`);
  const [asking, setAsking] = useState<IngestKeyDto | undefined>();
  const gone = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const buttons = useFocusTargets<string>();
  const [shown, setShown] = useState<{ label: string; secret: string } | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (make.pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const label = formText(data, 'label');
    const site = formText(data, 'sourceId');
    make.run({ entityId, label, sourceId: site === '' ? null : site }, (made) => {
      setShown({ label: made.key.label, secret: made.secret });
      form.reset();
      onChanged();
    });
  }

  return (
    <section aria-labelledby={`${id}-keys`} className="flex flex-col gap-3">
      {/* Takes focus once a key is off, when its button has gone. */}
      <h2 id={`${id}-keys`} ref={heading} tabIndex={-1} className="text-h2">
        {t('keysHeading')}
      </h2>
      <p className="text-text-muted text-sm">{t('keysIntro')}</p>
      {shown === undefined ? null : (
        <div
          role="status"
          className="border-border bg-card flex flex-col gap-2 rounded-md border p-4"
        >
          <p className="font-semibold">{t('keyMade', { label: shown.label })}</p>
          <code data-dynamic className="bg-muted rounded-sm px-2 py-1 font-mono text-sm break-all">
            {shown.secret}
          </code>
          <p className="text-text-muted text-sm">{t('keyOnce')}</p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setShown(undefined);
              }}
            >
              {t('keyCopied')}
            </Button>
          </div>
        </div>
      )}
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <Field id={`${id}-site`} label={t('keySite')} helper={t('keySiteHelper')}>
          {/* Keyed on the sites, so a website connected meanwhile becomes the choice. */}
          <Select
            key={sites.map((s) => s.id).join(',')}
            name="sourceId"
            defaultValue={sites[0]?.id ?? ''}
          >
            <option value="">{t('noSite')}</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={`${id}-label`}
          label={t('keyLabel')}
          helper={t('keyLabelHelper')}
          actions={
            <Button type="submit" pending={make.pending}>
              {t('makeKey')}
            </Button>
          }
        >
          <Input name="label" required maxLength={80} autoComplete="off" />
        </Field>
        <FailureMessage failure={make.failure} />
      </form>
      {keys.length === 0 ? (
        <EmptyState message={t('noKeys')} />
      ) : (
        <ul className="divide-border flex flex-col divide-y" aria-label={t('keysHeading')}>
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-semibold">{k.label}</span>
                <span className="text-text-muted text-sm">
                  {t('endsWith', { hint: k.keyHint })}
                </span>
                <span className="text-text-muted text-sm">
                  {k.sourceId === null
                    ? t('noSite')
                    : t('forSite', {
                        name: sites.find((s) => s.id === k.sourceId)?.name ?? t('siteGone'),
                      })}
                </span>
                <span className="text-text-muted text-sm">
                  {k.revokedAt !== null
                    ? t.rich('turnedOff', momentValues(k.revokedAt))
                    : k.lastUsedAt === null
                      ? t('neverUsed')
                      : t.rich('lastUsed', momentValues(k.lastUsedAt))}
                </span>
              </div>
              {k.revokedAt === null ? (
                <Button
                  variant="ghost"
                  size="sm"
                  ref={buttons.ref(k.id)}
                  aria-label={t('turnOffLabel', { label: k.label })}
                  onClick={() => {
                    setAsking(k);
                  }}
                >
                  {t('turnOff')}
                </Button>
              ) : (
                <StatusBadge tone="neutral">{t('off')}</StatusBadge>
              )}
            </li>
          ))}
        </ul>
      )}
      {asking === undefined ? null : (
        <ConfirmCommand
          title={t('turnOffTitle', { label: asking.label })}
          body={t('turnOffBody')}
          confirm={t('turnOff')}
          action={revokeIngestKey}
          input={{ entityId, keyId: asking.id }}
          returnFocusTo={() => [
            gone.current === asking.id ? [] : buttons.get(asking.id),
            heading.current,
          ]}
          onDone={() => {
            gone.current = asking.id;
            setAsking(undefined);
            toast.success(t('keyTurnedOff', { label: asking.label }));
            onChanged();
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </section>
  );
}
