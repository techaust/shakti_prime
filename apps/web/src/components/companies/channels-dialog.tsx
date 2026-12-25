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
  useFocusTargets,
  type ReturnFocusTo,
} from '@shakti/ui';
import { CheckField } from '@shakti/ui/checkbox';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { archiveEntityChannel, setEntityChannel, type CompanyNumbers } from '../../actions/org';
import { ENTITY_CHANNEL_KINDS } from '../../screens/contract-values';
import { formatPhone } from '../../screens/format';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useFailureSentence } from './failure-sentence';
import { FormDialog } from './form-dialog';

/** The calling channels, whose numbers carry a DLT header and must be of their series. */
const CALLING: ReadonlySet<EntityChannelKind> = new Set(['call_promo_140', 'call_service_160']);

/**
 * Settings › Companies, a company's numbers (docs/03-roadmap-appendix/phase2.md §5.2): its WhatsApp,
 * 140-series, 160-series, incoming-calls and missed-call numbers, whether each was checked, and
 * plainly when a calling number is not of its series (every call on it is refused). An Executive
 * adds or changes a number, or takes one out of use after a question that says what stops; the
 * numbers are the client's, entered here.
 */
export function ChannelsDialog({
  company,
  numbers,
  failure,
  returnFocusTo,
  onClose,
}: {
  company: EntityDto;
  /** As the page read them; it reads them again after each change. */
  numbers: CompanyNumbers | undefined;
  failure: CommandFailure | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('companies.channels');
  const common = useTranslations('common');
  const router = useRouter();
  const [editing, setEditing] = useState<EntityChannelKind | undefined>();
  const [archiving, setArchiving] = useState<EntityChannelDto | undefined>();
  const buttons = useFocusTargets<EntityChannelKind>();
  const archiveButtons = useFocusTargets<EntityChannelKind>();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('title', { name: company.legalName })}</DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        {numbers === undefined ? (
          <FailureMessage failure={failure} />
        ) : (
          <ul className="divide-border flex flex-col divide-y" aria-label={t('listLabel')}>
            {ENTITY_CHANNEL_KINDS.map((kind) => {
              const channel = numbers.inUse.find((c) => c.channel === kind);
              const name = t(`kind.${kind}`);
              return (
                <li
                  key={kind}
                  // The buttons keep their place whatever stands in the row.
                  className="grid items-start gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <div className="flex min-w-0 flex-col items-start gap-1">
                    <span className="font-semibold">{name}</span>
                    {channel === undefined ? (
                      <span className="text-text-muted">{t('notConnected')}</span>
                    ) : (
                      <>
                        <span className="tabular-nums">{formatPhone(channel.numberE164)}</span>
                        <StatusBadge tone={channel.verifiedAt === null ? 'neutral' : 'success'}>
                          {channel.verifiedAt === null ? t('unverified') : t('verified')}
                        </StatusBadge>
                        {channel.inSeries === false ? (
                          <span className="text-danger">
                            {t(kind === 'call_service_160' ? 'outOfSeries160' : 'outOfSeries140')}
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    {channel === undefined ? null : (
                      <Button
                        ref={archiveButtons.ref(kind)}
                        variant="ghost"
                        size="sm"
                        aria-label={t('archiveLabel', { kind: name })}
                        onClick={() => {
                          setArchiving(channel);
                        }}
                      >
                        {t('archive')}
                      </Button>
                    )}
                    <Button
                      ref={buttons.ref(kind)}
                      variant="secondary"
                      size="sm"
                      aria-label={t(channel === undefined ? 'addLabel' : 'editLabel', {
                        kind: name,
                      })}
                      onClick={() => {
                        setEditing(kind);
                      }}
                    >
                      {channel === undefined ? t('add') : t('edit')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('close')}
          </Button>
        </DialogFooter>
        {archiving === undefined ? null : (
          <ArchiveQuestion
            company={company}
            channel={archiving}
            // The button goes with the number, so the focus goes on to Add in its place.
            returnFocusTo={() => [
              archiveButtons.get(archiving.channel),
              buttons.get(archiving.channel),
            ]}
            onClose={() => {
              setArchiving(undefined);
            }}
            onDone={() => {
              setArchiving(undefined);
              router.refresh();
            }}
          />
        )}
        {editing === undefined ? null : (
          <NumberDialog
            company={company}
            kind={editing}
            current={numbers?.inUse.find((c) => c.channel === editing)}
            returnFocusTo={() => [buttons.get(editing)]}
            onSaved={() => {
              setEditing(undefined);
              router.refresh();
            }}
            onClose={() => {
              setEditing(undefined);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The question before a number is taken out of use: what stops at once, and for which company. */
function ArchiveQuestion({
  company,
  channel,
  returnFocusTo,
  onClose,
  onDone,
}: {
  company: EntityDto;
  channel: EntityChannelDto;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('companies.channels');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(archiveEntityChannel);
  const refusal = useFailureSentence(failure);
  const kind = t(`kind.${channel.channel}`);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('archiveQuestion.title', { kind })}
      detail={`${t(`archiveQuestion.stops.${channel.channel}`, {
        company: company.legalName,
        number: formatPhone(channel.numberE164),
      })} ${t('archiveQuestion.comesBack')}`}
      confirmLabel={t('archive')}
      keepLabel={t('archiveQuestion.keep')}
      serious
      pending={pending}
      error={refusal}
      onConfirm={() => {
        run({ entityId: company.id, channelId: channel.id }, () => {
          toast.success(t('archived', { kind }));
          onDone();
        });
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}

/** One number, added or changed, over the list of them. */
function NumberDialog({
  company,
  kind,
  current,
  returnFocusTo,
  onSaved,
  onClose,
}: {
  company: EntityDto;
  kind: EntityChannelKind;
  current: EntityChannelDto | undefined;
  returnFocusTo: ReturnFocusTo;
  onSaved: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('companies.channels');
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

  function submit(data: FormData) {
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
      () => {
        toast.success(t('saved', { kind: t(`kind.${kind}`) }));
        onSaved();
      },
    );
  }

  return (
    <FormDialog
      title={t(`kind.${kind}`)}
      submitLabel={t('save')}
      pending={pending}
      failure={failures.formFailure}
      returnFocusTo={returnFocusTo}
      onSubmit={submit}
      onClose={onClose}
    >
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
      <CheckField
        name="verified"
        label={t('verifiedCheck')}
        checked={verified}
        onChange={(e) => {
          setTicked(e.currentTarget.checked);
        }}
      />
    </FormDialog>
  );
}
