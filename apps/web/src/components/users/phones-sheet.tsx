'use client';

import type {
  EmptyMobileDeviceDto,
  MobileDeviceDto,
  MobileDeviceListDto,
  UserDto,
} from '@shakti/contracts';
import {
  Button,
  EmptyState,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  StatusBadge,
  toast,
} from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  emptyMobileDevice,
  listMobileDevices,
  revokeMobileDevice,
  withdrawMobileDeviceEmpty,
} from '../../actions/field';
import { useErrorWords } from '../../i18n/use-error-words';
import { formatDateTime } from '../../screens/format';
import { phoneIncidentHref } from '../../screens/privacy';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * The phones one person has signed in to the field app on, newest first (Admin › Team members ›
 * Phones, and People › Phones). A phone still signed in can be signed out: its next call to the BOS
 * is refused and the app asks for the email and password again. A lost or stolen one can also be
 * emptied (fu-phone-empty): Shakti Field removes everything it keeps on it once it hears the order.
 */
export function PhonesSheet({ user }: { user: Pick<UserDto, 'id' | 'displayName'> }) {
  const t = useTranslations('users.phones');
  const { load, pending, failure } = useQuery<MobileDeviceListDto>();
  const [phones, setPhones] = useState<MobileDeviceDto[] | undefined>();

  const read = useCallback(() => {
    load(
      () => listMobileDevices({ userId: user.id }),
      (list) => {
        setPhones(list);
      },
    );
  }, [load, user.id]);
  useEffect(read, [read]);

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t('title', { name: user.displayName })}</SheetTitle>
        <SheetDescription>{t('intro')}</SheetDescription>
      </SheetHeader>
      <FailureMessage failure={failure} />
      {phones === undefined ? (
        pending ? (
          <ul className="flex flex-col gap-3" aria-busy>
            {[0, 1].map((i) => (
              <li key={i} className="border-border flex flex-col gap-2 rounded-lg border p-4">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-3/4" />
              </li>
            ))}
          </ul>
        ) : null
      ) : phones.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {phones.map((phone) => (
            <PhoneItem
              key={phone.id}
              phone={phone}
              person={user.displayName}
              onChanged={(changed) => {
                setPhones((all) => all?.map((x) => (x.id === changed.id ? changed : x)));
                // What the phone has said meanwhile, as the office has it.
                read();
              }}
              // Refused, this list is older than the office's: a colleague, or the phone, was first.
              onRefused={read}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** The sheet is narrow: with large text a button's words go on two lines, inside their card. */
const WRAPS =
  'h-auto min-h-8 max-w-full shrink py-1 whitespace-normal max-md:h-auto max-md:min-h-control-phone';

function PhoneItem({
  phone,
  person,
  onChanged,
  onRefused,
}: {
  phone: MobileDeviceDto;
  person: string;
  onChanged: (phone: MobileDeviceDto) => void;
  onRefused: () => void;
}) {
  const t = useTranslations('users.phones');
  // One key per shown phone: pressing Sign out twice signs it out once.
  const signOut = useCommand(revokeMobileDevice);
  const withdraw = useCommand(withdrawMobileDeviceEmpty);
  const [asking, setAsking] = useState(false);
  // An order given here by someone who keeps no register: the Executives are told of it.
  const [executivesTold, setExecutivesTold] = useState(false);
  const emptyButton = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLLIElement>(null);
  const name = phone.name ?? t('phone');
  const live = phone.revokedAt === null;
  const { empty } = phone;
  const refused = { onFailed: onRefused };

  return (
    <li
      ref={line}
      tabIndex={-1}
      className="border-border bg-surface flex flex-col gap-2 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{name}</span>
        <PhoneBadge phone={phone} />
      </div>
      <div className="text-text-muted flex flex-col gap-1 text-sm">
        <p>{t('started', { time: formatDateTime(phone.signedInAt) })}</p>
        {phone.lastSeenAt === null ? null : (
          <p>{t('lastUsed', { time: formatDateTime(phone.lastSeenAt) })}</p>
        )}
        <SyncLines phone={phone} />
        <p>{t('version', { version: phone.appVersion })}</p>
        {phone.revokedAt === null ? null : (
          <p>{t('endedAt', { time: formatDateTime(phone.revokedAt) })}</p>
        )}
        {phone.revokedReason === null ? null : <p>{t(`reason.${phone.revokedReason}`)}</p>}
        <EmptyLines empty={phone.empty} />
        {phone.emptiedWithColleague ? <p>{t('emptiedWithColleague')}</p> : null}
      </div>
      {empty === null ? null : empty.mayRecord ? (
        <p className="text-sm">
          {t('recordHint')}{' '}
          <Link
            href={phoneIncidentHref(phone.id)}
            className="text-accent-text underline underline-offset-4"
          >
            {t('recordLink')}
          </Link>
        </p>
      ) : executivesTold ? (
        <p className="text-sm">{t('executivesTold')}</p>
      ) : null}
      <FailureMessage failure={signOut.failure ?? withdraw.failure} />
      <div className="flex flex-wrap gap-2">
        {live ? (
          <Button
            variant="secondary"
            size="sm"
            pending={signOut.pending}
            className={WRAPS}
            aria-label={t('signOutLabel', { phone: name })}
            onClick={() => {
              signOut.run(
                { id: phone.id },
                (result) => {
                  onChanged({ ...phone, revokedAt: result.revokedAt, revokedReason: 'revoked' });
                  toast.success(t('done'));
                },
                refused,
              );
            }}
          >
            {t('signOut')}
          </Button>
        ) : null}
        {phone.emptiedWithColleague ? null : empty === null ? (
          <Button
            ref={emptyButton}
            variant="secondary"
            size="sm"
            className={WRAPS}
            aria-label={t(live ? 'signOutAndEmptyLabel' : 'emptyLabel', { phone: name })}
            onClick={() => {
              setAsking(true);
            }}
          >
            {t(live ? 'signOutAndEmpty' : 'emptyPhone')}
          </Button>
        ) : empty.toldAt === null ? (
          <Button
            variant="secondary"
            size="sm"
            pending={withdraw.pending}
            className={WRAPS}
            aria-label={t('keepLabel', { phone: name })}
            onClick={() => {
              withdraw.run(
                { id: phone.id },
                () => {
                  setExecutivesTold(false);
                  onChanged({ ...phone, empty: null });
                  toast.success(t('keepDone'));
                },
                refused,
              );
            }}
          >
            {t('keep')}
          </Button>
        ) : null}
      </div>
      <EmptyQuestion
        phone={phone}
        name={name}
        person={person}
        open={asking}
        onOpenChange={setAsking}
        returnFocusTo={() => [emptyButton.current, line.current]}
        onRefused={onRefused}
        onOrdered={(order) => {
          setAsking(false);
          setExecutivesTold(!order.mayRecord);
          onChanged({
            ...phone,
            revokedAt: order.revokedAt,
            revokedReason: phone.revokedReason ?? 'revoked',
            empty: {
              askedAt: order.emptyAskedAt,
              toldAt: null,
              emptied: null,
              mayRecord: order.mayRecord,
            },
          });
          toast.success(t('emptyDone'));
        }}
      />
    </li>
  );
}

/** How the phone stands, in a word or two. */
function PhoneBadge({ phone }: { phone: MobileDeviceDto }) {
  const t = useTranslations('users.phones');
  if (phone.revokedAt === null) return <StatusBadge tone="success">{t('signedIn')}</StatusBadge>;
  if (phone.emptiedWithColleague) return <StatusBadge tone="neutral">{t('emptied')}</StatusBadge>;
  if (phone.empty === null) return <StatusBadge tone="neutral">{t('signedOut')}</StatusBadge>;
  if (phone.empty.emptied === null) {
    return <StatusBadge tone="warning">{t('toEmpty')}</StatusBadge>;
  }
  return <StatusBadge tone="neutral">{t('emptied')}</StatusBadge>;
}

/**
 * Where the order to empty the phone stands, in the phone's own words: nothing here says that it
 * was reached, or is empty, before it said so.
 */
export function EmptyLines({ empty }: Pick<MobileDeviceDto, 'empty'>) {
  const t = useTranslations('users.phones');
  if (empty === null) return null;
  if (empty.emptied !== null) {
    const { changes, photos } = empty.emptied;
    const time = formatDateTime(empty.emptied.at);
    return (
      <p>
        {changes === null || photos === null
          ? t('emptiedUncounted', { time })
          : changes + photos === 0
            ? t('emptiedClean', { time })
            : t('emptiedAt', { time, changes, photos })}
      </p>
    );
  }
  return (
    <>
      <p>{t('emptyAsked', { time: formatDateTime(empty.askedAt) })}</p>
      <p>
        {empty.toldAt === null
          ? t('emptyNotReached')
          : t('emptyTold', { time: formatDateTime(empty.toldAt) })}
      </p>
    </>
  );
}

/**
 * The question before a phone is emptied: who it is for, what goes and does not come back, what the
 * phone last said was waiting on it, and that it hears only when it is opened with a signal. It
 * never says how much is lost, only what the phone said.
 */
function EmptyQuestion({
  phone,
  name,
  person,
  open,
  onOpenChange,
  returnFocusTo,
  onOrdered,
  onRefused,
}: {
  phone: MobileDeviceDto;
  name: string;
  person: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: () => (HTMLElement | null)[];
  onOrdered: (order: EmptyMobileDeviceDto) => void;
  onRefused: () => void;
}) {
  const t = useTranslations('users.phones');
  const { run, pending, failure } = useCommand(emptyMobileDevice);
  const words = useErrorWords(failure?.error);
  const live = phone.revokedAt === null;
  const { waiting } = phone;
  const lines: ReactNode[] = [
    t(live ? 'askUse' : 'askUseSignedOut', { name: person }),
    t('askRemoves'),
    waiting === null
      ? t('askNoReport')
      : t('askWaiting', {
          time: formatDateTime(waiting.reportedAt),
          changes: waiting.changes,
          photos: waiting.photos,
        }),
    phone.lastSeenAt === null
      ? t('askWhen')
      : `${t('askWhen')} ${t('askLastUsed', { time: formatDateTime(phone.lastSeenAt) })}`,
  ];
  return (
    <Question
      open={open}
      onOpenChange={onOpenChange}
      title={t('askTitle', { phone: name })}
      detail={lines.map((line, i) => (
        <span key={i} className={i === 0 ? 'block' : 'mt-3 block'}>
          {line}
        </span>
      ))}
      confirmLabel={t(live ? 'signOutAndEmpty' : 'emptyPhone')}
      keepLabel={t('askKeep')}
      serious
      pending={pending}
      error={
        failure === undefined
          ? undefined
          : failure.person !== undefined
            ? t('usedBy', { name: failure.person })
            : (failure.sentence ?? words(failure.error, { reference: failure.reference }))
      }
      onConfirm={() => {
        run({ id: phone.id, confirm: true }, onOrdered, { onFailed: onRefused });
      }}
      returnFocusTo={returnFocusTo}
      failed={t('askFailed')}
    />
  );
}

/**
 * G4 (docs/runs/phase4/g4-phase4-exit.md point 4): how the phone's sync stands, read from the
 * columns the mobile routes keep: when it last synced (and the calls that failed since), and what
 * waited on it at its last report. A stuck phone's runbook (INCIDENTS) starts here.
 */
function SyncLines({ phone }: { phone: MobileDeviceDto }) {
  const t = useTranslations('users.phones');
  const { waiting } = phone;
  return (
    <>
      <p>
        {phone.lastSyncedAt === null
          ? t('neverSynced')
          : t('lastSynced', { time: formatDateTime(phone.lastSyncedAt) })}
      </p>
      {phone.syncFailures === 0 || phone.syncFailingSince === null ? null : (
        <p className="text-danger">
          {t('syncFailing', {
            count: phone.syncFailures,
            time: formatDateTime(phone.syncFailingSince),
          })}
        </p>
      )}
      {/* An emptied phone's own count stands in its place. */}
      {waiting === null || phone.empty?.emptied != null ? null : (
        <p>
          {phone.emptiedWithColleague
            ? t('waitedLast', {
                time: formatDateTime(waiting.reportedAt),
                changes: waiting.changes,
                photos: waiting.photos,
              })
            : waiting.oldestPhotoAt === null
              ? t('waiting', {
                  time: formatDateTime(waiting.reportedAt),
                  changes: waiting.changes,
                  photos: waiting.photos,
                })
              : t('waitingOldest', {
                  time: formatDateTime(waiting.reportedAt),
                  changes: waiting.changes,
                  photos: waiting.photos,
                  oldest: formatDateTime(waiting.oldestPhotoAt),
                })}
        </p>
      )}
    </>
  );
}
