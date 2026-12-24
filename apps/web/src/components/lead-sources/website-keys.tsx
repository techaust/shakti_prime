'use client';

import type { IngestKeyDto } from '@shakti/contracts';
import { Button, Field, Input, StatusBadge, toast, useFocusTargets } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useFormatter, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { createIngestKey, revokeIngestKey } from '../../actions/lead-sources';
import { momentValues } from '../date-time';
import type { ConfirmCommand as ConfirmCommandType } from '../screens/confirm-dialog';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** The question before a key is turned off, fetched when it is first asked. */
const ConfirmCommand = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmCommand),
  { loading: () => null },
) as typeof ConfirmCommandType;

/**
 * The keys one website sends its enquiries with, or the ones that are for no website: made here
 * (each is shown once) and turned off, which says what stops and asks first.
 */
export function WebsiteKeys({
  entityId,
  siteId,
  keys,
}: {
  entityId: number;
  /** The website the keys are for; null for the keys that are for none. */
  siteId: string | null;
  keys: readonly IngestKeyDto[];
}) {
  const t = useTranslations('leadSources');
  const format = useFormatter();
  const router = useRouter();
  const id = useId();
  const make = useCommand(createIngestKey);
  const [asking, setAsking] = useState<IngestKeyDto | undefined>();
  const gone = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const buttons = useFocusTargets<string>();
  const [shown, setShown] = useState<{ label: string; secret: string } | undefined>();
  const on = keys.filter((k) => k.revokedAt === null);
  const off = keys.filter((k) => k.revokedAt !== null);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (make.pending) return;
    const form = e.currentTarget;
    make.run(
      { entityId, label: formText(new FormData(form), 'label'), sourceId: siteId },
      (made) => {
        setShown({ label: made.key.label, secret: made.secret });
        form.reset();
        router.refresh();
      },
    );
  }

  const row = (k: IngestKeyDto) => (
    <li
      key={k.id}
      className="border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium break-words">{k.label}</span>
        <span className="text-text-muted">
          {t('endsWith', { hint: k.keyHint })} ·{' '}
          {k.revokedAt !== null
            ? t.rich('turnedOff', momentValues(k.revokedAt))
            : k.lastUsedAt === null
              ? t('neverUsed')
              : t.rich('lastUsed', momentValues(k.lastUsedAt))}
        </span>
        {siteId === null && k.sourceId !== null ? (
          <span className="text-text-muted">{t('siteGone')}</span>
        ) : null}
      </span>
      {k.revokedAt === null ? (
        <Button
          variant="secondary"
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
  );

  return (
    <section aria-labelledby={`${id}-keys`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {/* Takes the focus once a key is off, when its button has gone. */}
        <h2 id={`${id}-keys`} ref={heading} tabIndex={-1} className="text-h3">
          {siteId === null ? t('otherKeys') : t('keysHeading')}
        </h2>
        <p className="text-text-muted max-w-form">
          {siteId === null ? t('otherKeysIntro') : t('keysIntro')}
        </p>
      </div>
      {shown === undefined ? null : (
        <div role="status">
          <NoticeBand
            tone="done"
            title={t('keyMade', { label: shown.label })}
            detail={
              <>
                <code data-dynamic className="text-text block py-1 font-mono break-all">
                  {shown.secret}
                </code>
                {t('keyOnce')}
              </>
            }
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setShown(undefined);
                }}
              >
                {t('keyCopied')}
              </Button>
            }
          />
        </div>
      )}
      {on.length === 0 ? (
        <p className="text-text-muted">{siteId === null ? t('noOtherKeys') : t('noKeys')}</p>
      ) : (
        <ul aria-label={t('keysHeading')} className="border-border flex flex-col border-t">
          {on.map(row)}
        </ul>
      )}
      {off.length === 0 ? null : (
        <Fold title={t('keysOff')} count={format.number(off.length)}>
          <ul aria-label={t('keysOff')} className="flex flex-col">
            {off.map(row)}
          </ul>
        </Fold>
      )}
      <form onSubmit={submit} noValidate className="max-w-form flex flex-col gap-2">
        <Field
          id={`${id}-label`}
          label={t('keyLabel')}
          helper={t('keyLabelHelper')}
          actions={
            <Button type="submit" variant="secondary" pending={make.pending}>
              {t('makeKey')}
            </Button>
          }
        >
          <Input name="label" required maxLength={80} autoComplete="off" />
        </Field>
        <FailureMessage failure={make.failure} />
      </form>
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
            router.refresh();
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </section>
  );
}
