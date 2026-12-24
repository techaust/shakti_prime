'use client';

import type { EntityChannelDto, EntityChannelKind, EntityDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  StatusBadge,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  archiveEntityChannel,
  loadCompanyNumbers,
  restoreEntityChannel,
  setClickToDial,
  setEntityChannel,
  type CompanyNumbers,
} from '../../actions/org';
import { ENTITY_CHANNEL_KINDS } from '../../screens/contract-values';
import { formatPhone } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';

/** The calling channels, whose numbers carry a DLT header and must be of their series. */
const CALLING: ReadonlySet<EntityChannelKind> = new Set(['call_promo_140', 'call_service_160']);

/**
 * Settings › Companies › Channels (docs/03-roadmap-appendix/phase2.md §5.2): a company's WhatsApp,
 * 140-series, 160-series, incoming-calls and missed-call numbers, whether each was checked, and
 * plainly when a calling number is not of its series (every call on it is refused). An Executive
 * adds or changes a number, takes one out of use or brings it back, and turns calling from the
 * screen on or off for the company; the numbers are the client's, entered here.
 */
export function ChannelsDialog({
  company,
  closeLabel,
  returnFocusTo,
  onClose,
}: {
  company: EntityDto;
  closeLabel: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('companies.channels');
  const { load, failure: readFailure } = useQuery<CompanyNumbers>();
  const [numbers, setNumbers] = useState<CompanyNumbers | undefined>();
  const [editing, setEditing] = useState<EntityChannelKind | undefined>();

  // Read again after each change: the server decides which numbers may be brought back.
  const reload = useCallback(() => {
    load(() => loadCompanyNumbers({ entityId: company.id }), setNumbers);
  }, [company.id, load]);
  useEffect(reload, [reload]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={closeLabel} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('title', { name: company.legalName })}</DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        {numbers === undefined ? (
          readFailure === undefined ? (
            <p className="text-text-muted text-sm" role="status">
              {t('loading')}
            </p>
          ) : (
            <FailureMessage failure={readFailure} />
          )
        ) : editing === undefined ? (
          <div className="flex flex-col gap-6">
            <ChannelList
              company={company}
              channels={numbers.inUse}
              onEdit={setEditing}
              onArchived={reload}
            />
            <OutOfUse company={company} channels={numbers.outOfUse} onRestored={reload} />
            <ClickToDialSwitch company={company} on={numbers.clickToDial} onChanged={reload} />
            <FailureMessage failure={readFailure} />
          </div>
        ) : (
          <ChannelForm
            company={company}
            kind={editing}
            current={numbers.inUse.find((c) => c.channel === editing)}
            onSaved={() => {
              reload();
              setEditing(undefined);
            }}
            onCancel={() => {
              setEditing(undefined);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChannelList({
  company,
  channels,
  onEdit,
  onArchived,
}: {
  company: EntityDto;
  channels: readonly EntityChannelDto[];
  onEdit: (kind: EntityChannelKind) => void;
  onArchived: () => void;
}) {
  const t = useTranslations('companies.channels');
  const common = useTranslations('common');
  const archive = useCommand(archiveEntityChannel);
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-border flex flex-col divide-y" aria-label={t('listLabel')}>
        {ENTITY_CHANNEL_KINDS.map((kind) => {
          const channel = channels.find((c) => c.channel === kind);
          return (
            <li key={kind} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-semibold">{t(`kind.${kind}`)}</span>
                {channel === undefined ? (
                  <span className="text-text-muted text-sm">{common('notSet')}</span>
                ) : (
                  <>
                    <span className="tabular-nums">{formatPhone(channel.numberE164)}</span>
                    <span className="flex flex-wrap gap-2">
                      <StatusBadge tone={channel.verifiedAt === null ? 'neutral' : 'success'}>
                        {channel.verifiedAt === null ? t('unverified') : t('verified')}
                      </StatusBadge>
                    </span>
                    {channel.inSeries === false ? (
                      <span className="text-danger text-sm">
                        {t(kind === 'call_service_160' ? 'outOfSeries160' : 'outOfSeries140')}
                      </span>
                    ) : null}
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t(channel === undefined ? 'addLabel' : 'editLabel', {
                    kind: t(`kind.${kind}`),
                  })}
                  onClick={() => {
                    onEdit(kind);
                  }}
                >
                  {channel === undefined ? t('add') : t('edit')}
                </Button>
                {channel === undefined ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    pending={archive.pending}
                    aria-label={t('archiveLabel', { kind: t(`kind.${kind}`) })}
                    onClick={() => {
                      archive.run({ entityId: company.id, channelId: channel.id }, () => {
                        onArchived();
                        toast.success(t('archived', { kind: t(`kind.${kind}`) }));
                      });
                    }}
                  >
                    {t('archive')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <FailureMessage failure={archive.failure} />
    </div>
  );
}

/** The numbers taken out of use, each brought back as it was with one press. */
function OutOfUse({
  company,
  channels,
  onRestored,
}: {
  company: EntityDto;
  channels: readonly EntityChannelDto[];
  onRestored: () => void;
}) {
  const t = useTranslations('companies.channels');
  const restore = useCommand(restoreEntityChannel);
  if (channels.length === 0) return null;
  return (
    <section aria-labelledby="numbers-out-of-use" className="flex flex-col gap-2">
      <h3 id="numbers-out-of-use" className="font-semibold">
        {t('outOfUse')}
      </h3>
      <p className="text-text-muted text-sm">{t('outOfUseIntro')}</p>
      <ul className="divide-border flex flex-col divide-y" aria-labelledby="numbers-out-of-use">
        {channels.map((channel) => {
          const number = formatPhone(channel.numberE164);
          return (
            <li key={channel.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="flex min-w-0 flex-col">
                <span className="tabular-nums">{number}</span>
                <span className="text-text-muted text-sm">{t(`kind.${channel.channel}`)}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                pending={restore.pending}
                aria-label={t('restoreLabel', { number })}
                onClick={() => {
                  restore.run({ entityId: company.id, channelId: channel.id }, () => {
                    onRestored();
                    toast.success(t('restored', { number }));
                  });
                }}
              >
                {t('restore')}
              </Button>
            </li>
          );
        })}
      </ul>
      <FailureMessage failure={restore.failure} />
    </section>
  );
}

/** Whether the company's callers call from the screen, or dial every call by hand. */
function ClickToDialSwitch({
  company,
  on,
  onChanged,
}: {
  company: EntityDto;
  on: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations('companies.channels.clickToDial');
  const { run, pending, failure } = useCommand(
    setClickToDial,
    `${String(company.id)}:${String(on)}`,
  );
  return (
    <section aria-labelledby="click-to-dial" className="flex flex-col gap-2">
      <h3 id="click-to-dial" className="font-semibold">
        {t('heading')}
      </h3>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge tone={on ? 'success' : 'warning'}>{on ? t('on') : t('off')}</StatusBadge>
        <Button
          variant="secondary"
          size="sm"
          pending={pending}
          aria-label={on ? t('turnOffLabel') : t('turnOnLabel')}
          onClick={() => {
            run({ entityId: company.id, enabled: !on }, (saved) => {
              onChanged();
              toast.success(saved.enabled ? t('turnedOn') : t('turnedOff'));
            });
          }}
        >
          {on ? t('turnOff') : t('turnOn')}
        </Button>
      </div>
      <p className="text-text-muted text-sm">{on ? t('onNote') : t('offNote')}</p>
      <FailureMessage failure={failure} />
    </section>
  );
}

function ChannelForm({
  company,
  kind,
  current,
  onSaved,
  onCancel,
}: {
  company: EntityDto;
  kind: EntityChannelKind;
  current: EntityChannelDto | undefined;
  onSaved: (channel: EntityChannelDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('companies.channels');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(setEntityChannel, `${String(company.id)}:${kind}`);
  const failures = useFieldFailure(failure, ['number', 'providerRef', 'dltHeader']);
  const currentNumber = current?.numberE164 ?? '';
  const [typed, setTyped] = useState(currentNumber);
  // The tick the Executive gave, if any. Until then it shows the number's check, and only while
  // the field still holds that number: a new number starts unchecked (decision 2).
  const [ticked, setTicked] = useState<boolean | undefined>();
  const verified =
    ticked ??
    (current !== undefined && current.verifiedAt !== null && typed.trim() === currentNumber);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const providerRef = formText(data, 'providerRef');
    const dltHeader = formText(data, 'dltHeader');
    run(
      {
        entityId: company.id,
        channel: kind,
        number: formText(data, 'number'),
        providerRef: providerRef === '' ? null : providerRef,
        ...(CALLING.has(kind) ? { dltHeader: dltHeader === '' ? null : dltHeader } : {}),
        verified,
      },
      (saved) => {
        toast.success(t('saved', { kind: t(`kind.${kind}`) }));
        onSaved(saved);
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h3 className="font-semibold">{t(`kind.${kind}`)}</h3>
      <Field
        id="channel-number"
        label={t('number')}
        helper={t(CALLING.has(kind) ? 'numberHelperCalls' : 'numberHelper')}
        error={failures.fieldError('number')}
      >
        <Input
          name="number"
          value={typed}
          onChange={(e) => {
            setTyped(e.currentTarget.value);
          }}
          required
          inputMode="tel"
          maxLength={20}
          autoComplete="off"
        />
      </Field>
      <Field
        id="channel-reference"
        label={t('providerRef')}
        helper={t('providerRefHelper')}
        error={failures.fieldError('providerRef')}
      >
        <Input
          name="providerRef"
          defaultValue={current?.providerRef ?? ''}
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      {CALLING.has(kind) ? (
        <Field
          id="channel-header"
          label={t('dltHeader')}
          helper={t('dltHeaderHelper')}
          error={failures.fieldError('dltHeader')}
        >
          <Input
            name="dltHeader"
            defaultValue={current?.dltHeader ?? ''}
            maxLength={40}
            autoComplete="off"
          />
        </Field>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="verified"
          className="accent-accent size-4"
          checked={verified}
          onChange={(e) => {
            setTicked(e.currentTarget.checked);
          }}
        />
        {t('verifiedCheck')}
      </label>
      <FailureMessage failure={failures.formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
