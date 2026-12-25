'use client';

import type { MobileDeviceDto } from '@shakti/contracts';
import { Button, StatusBadge, toast, useFocusTargets, type ReturnFocusTo } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { keepDates } from '@shakti/ui/keep-dates';
import { PlainTable } from '@shakti/ui/plain-table';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { revokeMobileDevice, withdrawMobileDeviceEmpty } from '../../actions/field';
import { formatDateTime } from '../../screens/format';
import { phoneIncidentHref } from '../../screens/privacy';
import { onDemand } from '../companies/on-demand';
import { useFailureSentence } from '../companies/failure-sentence';
import { DateTime } from '../date-time';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';

/** Fetched when the first phone is to be emptied. */
const EmptyPhoneQuestion = onDemand(
  () => import('./empty-phone-question').then((m) => m.EmptyPhoneQuestion),
  (props) => {
    props.onClose();
  },
);

/**
 * A row is narrow on a phone: with large text a button's words go on two lines, inside it. In the
 * table, whose last column is as narrow as what it holds, they stay on one.
 */
const WRAPS =
  'h-auto min-h-8 max-w-full shrink py-1 whitespace-normal max-md:h-auto max-md:min-h-control-phone @md:whitespace-nowrap';

/** An order to empty the phone stands: it is signed out, and what is on it is still there. */
const isToEmpty = ({ empty }: MobileDeviceDto) => empty?.emptied === null;

/**
 * The phones a person is signed in to the field app on, newest first, with those being emptied,
 * each with how its sync stands, where it stands and what can be done with it; and those signed
 * out, folded. On the person's page in Admin › People, and on their page of People › Phones for a
 * manager of their company. A phone follows one company of its person, so a lost one is signed out
 * from any company they work in; its next call to the BOS is refused and the app asks for the email
 * and password again. A lost or stolen one is emptied too (fu-phone-empty): Shakti Field removes
 * everything it keeps on it once it hears the order.
 */
export function PersonPhones({
  name,
  data,
  failure,
}: {
  /** The person's. */
  name: string;
  data: readonly MobileDeviceDto[] | undefined;
  failure: CommandFailure | undefined;
}) {
  const t = useTranslations('users.phones');
  const router = useRouter();
  const [asked, setAsked] = useState<
    { phone: MobileDeviceDto; to: 'signOut' | 'empty' } | undefined
  >();
  // What an act answered stands until the page is read again, however long that takes.
  const [since, setSince] = useState<{
    of: typeof data;
    phones: Readonly<Record<string, Partial<MobileDeviceDto>>>;
  }>({ of: data, phones: {} });
  // The phones ordered here by somebody who keeps no register: the Executives are told of them.
  const [toldOf, setToldOf] = useState<readonly string[]>([]);
  const withdraw = useCommand(withdrawMobileDeviceEmpty);
  const [withdrawing, setWithdrawing] = useState<string | undefined>();
  const buttons = useFocusTargets<string>();

  const phones = (data ?? []).map((phone) =>
    since.of === data ? { ...phone, ...since.phones[phone.id] } : phone,
  );
  const inHand = phones.filter((phone) => phone.revokedAt === null || isToEmpty(phone));
  const out = phones.filter((phone) => !inHand.includes(phone));
  const nameOf = (phone: MobileDeviceDto) => phone.name ?? t('phone');
  const answered = (id: string, change: Partial<MobileDeviceDto>) => {
    setSince({
      of: data,
      phones: { ...(since.of === data ? since.phones : {}), [id]: change },
    });
    router.refresh();
  };
  // Refused, this page is older than the office's: a colleague, or the phone, was first.
  const refused = () => {
    router.refresh();
  };

  const device = {
    id: 'device',
    header: t('columns.device'),
    primary: true,
    cell: (phone: MobileDeviceDto) => (
      <>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{nameOf(phone)}</span>
          {isToEmpty(phone) ? (
            <StatusBadge tone="warning">{t('toEmpty')}</StatusBadge>
          ) : phone.emptiedWithColleague || phone.empty !== null ? (
            <StatusBadge tone="neutral">{t('emptied')}</StatusBadge>
          ) : null}
        </span>
        <span className="text-text-muted text-body-dense block font-normal">
          <Line>{t('started', { time: formatDateTime(phone.signedInAt) })}</Line>
          <SyncLines phone={phone} />
          <Line>{t('version', { version: phone.appVersion })}</Line>
          <EmptyLines empty={phone.empty} />
          {phone.emptiedWithColleague ? <Line>{t('emptiedWithColleague')}</Line> : null}
        </span>
        {phone.empty === null ? null : phone.empty.mayRecord ? (
          <span className="text-body-dense block font-normal">
            {t('recordHint')}{' '}
            <Link
              href={phoneIncidentHref(phone.id)}
              className="text-accent-text underline underline-offset-4"
            >
              {t('recordLink')}
            </Link>
          </span>
        ) : toldOf.includes(phone.id) ? (
          <span className="text-body-dense block font-normal">{t('executivesTold')}</span>
        ) : null}
      </>
    ),
  };
  const lastUsed = {
    id: 'lastUsed',
    header: t('columns.lastUsed'),
    cell: (phone: MobileDeviceDto) => <DateTime value={phone.lastSeenAt ?? phone.signedInAt} />,
  };
  const actions = {
    label: t('columns.action'),
    cell: (phone: MobileDeviceDto) => {
      const live = phone.revokedAt === null;
      const { empty } = phone;
      if (phone.emptiedWithColleague || (empty !== null && empty.toldAt !== null)) return null;
      return (
        <span className="flex flex-wrap gap-2 @md:justify-end @3xl:flex-nowrap">
          {live ? (
            <Button
              ref={buttons.ref(`${phone.id} signOut`)}
              variant="secondary"
              size="sm"
              className={WRAPS}
              aria-label={t('signOutLabel', { phone: nameOf(phone) })}
              onClick={() => {
                setAsked({ phone, to: 'signOut' });
              }}
            >
              {t('signOut')}
            </Button>
          ) : null}
          {empty === null ? (
            <Button
              ref={buttons.ref(`${phone.id} empty`)}
              variant="secondary"
              size="sm"
              className={WRAPS}
              aria-label={t(live ? 'signOutAndEmptyLabel' : 'emptyLabel', {
                phone: nameOf(phone),
              })}
              onClick={() => {
                setAsked({ phone, to: 'empty' });
              }}
            >
              {t(live ? 'signOutAndEmpty' : 'emptyPhone')}
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className={WRAPS}
              pending={withdraw.pending && withdrawing === phone.id}
              aria-label={t('keepOnLabel', { phone: nameOf(phone) })}
              onClick={() => {
                setWithdrawing(phone.id);
                withdraw.run(
                  { id: phone.id },
                  () => {
                    setToldOf((all) => all.filter((id) => id !== phone.id));
                    answered(phone.id, { empty: null });
                    toast.success(t('keepOnDone'));
                  },
                  { subject: phone.id, onFailed: refused },
                );
              }}
            >
              {t('keepOn')}
            </Button>
          )}
        </span>
      );
    },
  };

  return (
    <Section title={t('title')}>
      <FailureMessage failure={failure ?? withdraw.failure} />
      {data === undefined ? null : inHand.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <PlainTable
          caption={t('title')}
          rows={inHand}
          rowKey={(phone) => phone.id}
          columns={[device, lastUsed]}
          actions={actions}
        />
      )}
      {out.length === 0 ? null : (
        <Fold title={t('out')} count={out.length}>
          <PlainTable
            caption={t('outCaption')}
            rows={out}
            rowKey={(phone) => phone.id}
            columns={[
              device,
              lastUsed,
              {
                id: 'ended',
                header: t('columns.ended'),
                cell: (phone) => (
                  <>
                    {phone.revokedReason === null ? null : t(`reason.${phone.revokedReason}`)}
                    {phone.revokedAt === null ? null : (
                      <span className="text-text-muted text-body-dense block">
                        <DateTime value={phone.revokedAt} />
                      </span>
                    )}
                  </>
                ),
              },
            ]}
            actions={actions}
          />
        </Fold>
      )}
      {asked === undefined ? null : asked.to === 'signOut' ? (
        <SignPhoneOut
          phone={asked.phone}
          phoneName={nameOf(asked.phone)}
          name={name}
          returnFocusTo={() => [buttons.get(`${asked.phone.id} signOut`)]}
          onClose={() => {
            setAsked(undefined);
          }}
          onDone={(revokedAt) => {
            answered(asked.phone.id, { revokedAt, revokedReason: 'revoked' });
          }}
          onRefused={refused}
        />
      ) : (
        <EmptyPhoneQuestion
          phone={asked.phone}
          phoneName={nameOf(asked.phone)}
          name={name}
          returnFocusTo={() => [buttons.get(`${asked.phone.id} empty`)]}
          onClose={() => {
            setAsked(undefined);
          }}
          onDone={(order) => {
            if (!order.mayRecord) setToldOf((all) => [...all, order.id]);
            answered(order.id, {
              revokedAt: order.revokedAt,
              revokedReason: asked.phone.revokedReason ?? 'revoked',
              empty: {
                askedAt: order.emptyAskedAt,
                toldAt: null,
                emptied: null,
                mayRecord: order.mayRecord,
              },
            });
          }}
          onRefused={refused}
        />
      )}
    </Section>
  );
}

/** One sentence of a phone, on a line of its own, with its dates held together. */
function Line({ danger = false, children }: { danger?: boolean; children: string }) {
  return <span className={danger ? 'text-danger block' : 'block'}>{keepDates(children)}</span>;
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
      <Line>
        {changes === null || photos === null
          ? t('emptiedUncounted', { time })
          : changes + photos === 0
            ? t('emptiedClean', { time })
            : t('emptiedAt', { time, changes, photos })}
      </Line>
    );
  }
  return (
    <>
      <Line>{t('emptyAsked', { time: formatDateTime(empty.askedAt) })}</Line>
      <Line>
        {empty.toldAt === null
          ? t('emptyNotReached')
          : t('emptyTold', { time: formatDateTime(empty.toldAt) })}
      </Line>
    </>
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
      <Line>
        {phone.lastSyncedAt === null
          ? t('neverSynced')
          : t('lastSynced', { time: formatDateTime(phone.lastSyncedAt) })}
      </Line>
      {phone.syncFailures === 0 || phone.syncFailingSince === null ? null : (
        <Line danger>
          {t('syncFailing', {
            count: phone.syncFailures,
            time: formatDateTime(phone.syncFailingSince),
          })}
        </Line>
      )}
      {/* An emptied phone's own count stands in its place. */}
      {waiting === null || phone.empty?.emptied != null ? null : (
        <Line>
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
        </Line>
      )}
    </>
  );
}

function SignPhoneOut({
  phone,
  phoneName,
  name,
  returnFocusTo,
  onClose,
  onDone,
  onRefused,
}: {
  phone: MobileDeviceDto;
  phoneName: string;
  name: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (revokedAt: string) => void;
  onRefused: () => void;
}) {
  const t = useTranslations('users.phones');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(revokeMobileDevice);
  const refusal = useFailureSentence(failure);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('question', { phone: phoneName })}
      detail={t('questionDetail', { name })}
      confirmLabel={t('signOut')}
      keepLabel={t('keep')}
      pending={pending}
      error={refusal}
      onConfirm={() => {
        run(
          { id: phone.id },
          (result) => {
            toast.success(t('done'));
            onClose();
            onDone(result.revokedAt);
          },
          { onFailed: onRefused },
        );
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
