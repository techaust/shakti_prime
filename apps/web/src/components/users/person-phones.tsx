'use client';

import type { MobileDeviceDto, UserDto } from '@shakti/contracts';
import { Button, toast, useFocusTargets, type ReturnFocusTo } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { PlainTable } from '@shakti/ui/plain-table';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { revokeMobileDevice } from '../../actions/field';
import { formatDateTime } from '../../screens/format';
import { DateTime } from '../date-time';
import { useFailureSentence } from '../companies/failure-sentence';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';

/**
 * The phones a person is signed in to the field app on, newest first, each with how its sync
 * stands and its Sign out, and those signed out, folded. A phone follows one company of its person,
 * so a lost one is signed out from any company they work in; its next call to the BOS is refused
 * and the app asks for the email and password again.
 */
export function PersonPhones({
  user,
  data,
  failure,
}: {
  user: UserDto;
  data: readonly MobileDeviceDto[] | undefined;
  failure: CommandFailure | undefined;
}) {
  const t = useTranslations('users.phones');
  const p = useTranslations('users.person');
  const [ending, setEnding] = useState<MobileDeviceDto | undefined>();
  const buttons = useFocusTargets<string>();
  const current = (data ?? []).filter((phone) => phone.revokedAt === null);
  const out = (data ?? []).filter((phone) => phone.revokedAt !== null);
  const nameOf = (phone: MobileDeviceDto) => phone.name ?? t('phone');

  const device = {
    id: 'device',
    header: p('columns.device'),
    primary: true,
    cell: (phone: MobileDeviceDto) => (
      <>
        <span className="font-semibold">{nameOf(phone)}</span>
        <span className="text-text-muted text-body-dense block font-normal">
          <span className="block">{t('started', { time: formatDateTime(phone.signedInAt) })}</span>
          <SyncLines phone={phone} />
          <span className="block">{t('version', { version: phone.appVersion })}</span>
        </span>
      </>
    ),
  };
  const lastUsed = {
    id: 'lastUsed',
    header: p('columns.lastUsed'),
    cell: (phone: MobileDeviceDto) => <DateTime value={phone.lastSeenAt ?? phone.signedInAt} />,
  };

  return (
    <Section title={p('phones')}>
      <FailureMessage failure={failure} />
      {data === undefined ? null : current.length === 0 ? (
        <p className="text-text-muted">{p('noPhones')}</p>
      ) : (
        <PlainTable
          caption={p('phones')}
          rows={current}
          rowKey={(phone) => phone.id}
          columns={[device, lastUsed]}
          actions={{
            label: p('columns.action'),
            cell: (phone) => (
              <Button
                ref={buttons.ref(phone.id)}
                variant="secondary"
                size="sm"
                aria-label={t('signOutLabel', { phone: nameOf(phone) })}
                onClick={() => {
                  setEnding(phone);
                }}
              >
                {t('signOut')}
              </Button>
            ),
          }}
        />
      )}
      {out.length === 0 ? null : (
        <Fold title={p('phonesOut')} count={out.length}>
          <PlainTable
            caption={p('phonesOutCaption')}
            rows={out}
            rowKey={(phone) => phone.id}
            columns={[
              device,
              lastUsed,
              {
                id: 'ended',
                header: p('columns.ended'),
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
          />
        </Fold>
      )}
      {ending === undefined ? null : (
        <SignPhoneOut
          phone={ending}
          phoneName={nameOf(ending)}
          name={user.displayName}
          returnFocusTo={() => [buttons.get(ending.id)]}
          onClose={() => {
            setEnding(undefined);
          }}
        />
      )}
    </Section>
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
      <span className="block">
        {phone.lastSyncedAt === null
          ? t('neverSynced')
          : t('lastSynced', { time: formatDateTime(phone.lastSyncedAt) })}
      </span>
      {phone.syncFailures === 0 || phone.syncFailingSince === null ? null : (
        <span className="text-danger block">
          {t('syncFailing', {
            count: phone.syncFailures,
            time: formatDateTime(phone.syncFailingSince),
          })}
        </span>
      )}
      {waiting === null ? null : (
        <span className="block">
          {waiting.oldestPhotoAt === null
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
        </span>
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
}: {
  phone: MobileDeviceDto;
  phoneName: string;
  name: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('users.phones');
  const common = useTranslations('common');
  const router = useRouter();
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
        run({ id: phone.id }, () => {
          toast.success(t('done'));
          onClose();
          router.refresh();
        });
      }}
      returnFocusTo={returnFocusTo}
      failed={common('openFailed')}
    />
  );
}
