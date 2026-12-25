'use client';

import type { IngestKeyDto } from '@shakti/contracts';
import { Button, Field, Input, StatusBadge, toast, useFocusTargets } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useFormatter, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition, type SyntheticEvent } from 'react';
import { createIngestKey, listIngestSources, revokeIngestKey } from '../../actions/lead-sources';
import { momentValues } from '../date-time';
import type { ConfirmCommand as ConfirmCommandType } from '../screens/confirm-dialog';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { answerLost, settle } from '../screens/settle';
import { useCommand } from '../screens/use-command';
import type { KeyGuard as KeyGuardType } from './key-guard';
import { useTellUncopied } from './uncopied-key';

/** The question before a key is turned off, fetched when it is first asked. */
const ConfirmCommand = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmCommand),
  { loading: () => null },
) as typeof ConfirmCommandType;

/** What holds the page for a key nobody has copied, with its question's own code. */
const loadKeyGuard = () =>
  Promise.all([import('./key-guard'), import('../screens/leave-question')]).then(
    ([m]) => m.KeyGuard,
  );

/**
 * The keys one website sends its enquiries with, or the ones that are for no website: made here
 * (each is shown once) and turned off, which says what stops and asks first. A key on the page that
 * has not been copied holds the page: what holds it is fetched before the first key is made, so no
 * key is ever shown that could be left without a word. When the answer to a new key is lost the
 * list is read again, and a key that was made meanwhile is named in it as one nobody has.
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
  /** The keys made here and not copied yet, the newest last. */
  const [shown, setShown] = useState<readonly { id: string; label: string; secret: string }[]>([]);
  const inForm = useTellUncopied(shown.length > 0);
  // On a source's page the form's own guard asks; a page of keys alone fetches one.
  const [Guard, setGuard] = useState<typeof KeyGuardType>();
  const [fetching, startFetching] = useTransition();
  // Counts the presses that made no key, as the guard did not come.
  const [unmade, setUnmade] = useState(0);
  // Each lost answer: the name that was sent, and the keys there were before it.
  const [lost, setLost] = useState<readonly { label: string; before: ReadonlySet<string> }[]>([]);
  // The list read after a lost answer, until the page brings its own again.
  const [read, setRead] = useState<{ over: typeof keys; keys: typeof keys }>();
  const [reading, startReading] = useTransition();
  const all = read?.over === keys ? read.keys : keys;
  // The keys whose answer came, so somebody had them to copy.
  const [answered, setAnswered] = useState<readonly string[]>([]);
  const on = all.filter((k) => k.revokedAt === null);
  const off = all.filter((k) => k.revokedAt !== null);
  const nobodyHas = (k: IngestKeyDto) =>
    lost.some(({ label, before }) => k.label === label && !before.has(k.id)) &&
    !answered.includes(k.id);

  const copied = (id: string) => {
    setShown((waiting) => waiting.filter((key) => key.id !== id));
  };

  function readAgain() {
    startReading(async () => {
      const answer = await settle(() => listIngestSources({ entityId }));
      if (!answer.ok) return;
      const mine = new Set(
        answer.data.sources.flatMap((s) => (s.archivedAt === null ? [s.id] : [])),
      );
      setRead({
        over: keys,
        keys: answer.data.keys.filter((k) =>
          siteId === null ? k.sourceId === null || !mine.has(k.sourceId) : k.sourceId === siteId,
        ),
      });
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (make.pending || fetching) return;
    const form = e.currentTarget;
    const label = formText(new FormData(form), 'label').trim();
    if (inForm || Guard !== undefined) {
      makeKey(form, label);
      return;
    }
    startFetching(async () => {
      const guard = await loadKeyGuard().catch(() => undefined);
      // Gone from the page meanwhile: no key is made that nobody would see.
      if (heading.current === null) return;
      if (guard === undefined) {
        setUnmade((times) => times + 1);
        return;
      }
      setGuard(() => guard);
      setUnmade(0);
      makeKey(form, label);
    });
  }

  function makeKey(form: HTMLFormElement, label: string) {
    make.run(
      { entityId, label, sourceId: siteId },
      (made) => {
        setAnswered((ids) => [...ids, made.key.id]);
        setShown((waiting) => [
          ...waiting,
          { id: made.key.id, label: made.key.label, secret: made.secret },
        ]);
        form.reset();
        router.refresh();
      },
      {
        // A key is made afresh for each press, so a press after a lost answer is one of its own.
        subject: String(lost.length),
        onFailed: (failure) => {
          if (!answerLost(failure)) return;
          setLost((every) => [...every, { label, before: new Set(all.map((k) => k.id)) }]);
          readAgain();
        },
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
              ? t.rich(nobodyHas(k) ? 'neverCopied' : 'neverUsed', momentValues(k.createdAt))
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
      {shown.map((key) => (
        <NoticeBand
          key={key.id}
          tone="done"
          title={t('keyMade', { label: key.label })}
          detail={
            <>
              <code data-dynamic className="text-text block py-1 font-mono break-all">
                {key.secret}
              </code>
              {t('keyOnce')}
            </>
          }
          action={
            <Button
              variant="secondary"
              onClick={() => {
                copied(key.id);
              }}
            >
              {t('keyCopied')}
            </Button>
          }
        />
      ))}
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
            <Button type="submit" variant="secondary" pending={make.pending || fetching}>
              {t('makeKey')}
            </Button>
          }
        >
          <Input
            name="label"
            required
            maxLength={80}
            autoComplete="off"
            onFocus={() => {
              // Early, so that the press waits for nothing; one that fails is tried again by it.
              if (!inForm) loadKeyGuard().catch(() => undefined);
            }}
          />
        </Field>
        {unmade > 0 ? (
          <FailureMessage
            failure={{ error: 'not_saved', sentence: t('keyNotMade'), attempt: unmade }}
          />
        ) : make.failure !== undefined && answerLost(make.failure) ? (
          <div className="flex flex-col items-start gap-1">
            <p key={make.failure.attempt} role="alert" className="text-danger">
              {t('keyLost')}
            </p>
            <Button variant="link" pending={reading} onClick={readAgain}>
              {t('readKeys')}
            </Button>
          </div>
        ) : (
          <FailureMessage failure={make.failure} />
        )}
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
            copied(asking.id);
            setAsking(undefined);
            toast.success(t('keyTurnedOff', { label: asking.label }));
            router.refresh();
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
      {Guard === undefined ? null : <Guard waiting={shown.length > 0} />}
    </section>
  );
}
