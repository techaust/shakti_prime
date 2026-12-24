'use client';

import type { SessionDto, UserDto } from '@shakti/contracts';
import { Button, StatusBadge, toast, useFocusTargets, type ReturnFocusTo } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { PlainTable } from '@shakti/ui/plain-table';
import { Question } from '@shakti/ui/question';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { revokeSession } from '../../actions/admin';
import { DateTime, momentValues } from '../date-time';
import { useFailureSentence } from '../companies/failure-sentence';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useDeviceName } from './device-name';

/**
 * The browsers a person is signed in on now, each with its Sign out, and the sign-ins that have
 * ended with why, folded. A sign-in reaches every company of its person, so it is ended only where
 * all of those are being viewed.
 */
export function PersonSessions({
  user,
  data,
  failure,
  currentId,
  now,
}: {
  user: UserDto;
  data: readonly SessionDto[] | undefined;
  failure: CommandFailure | undefined;
  /** The sign-in this page is read with: it says so, and the menu's Sign out ends it. */
  currentId: string | undefined;
  now: string;
}) {
  const t = useTranslations('users.sessions');
  const p = useTranslations('users.person');
  const deviceName = useDeviceName();
  const [ending, setEnding] = useState<SessionDto | undefined>();
  const buttons = useFocusTargets<string>();
  const live = (s: SessionDto) => s.revokedAt === null && Date.parse(s.expiresAt) > Date.parse(now);
  const current = (data ?? []).filter(live);
  const ended = (data ?? []).filter((s) => !live(s));

  const device = {
    id: 'device',
    header: p('columns.device'),
    primary: true,
    cell: (s: SessionDto) => (
      <>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{deviceName(s.userAgent)}</span>
          {s.id === currentId ? <StatusBadge tone="info">{t('thisDevice')}</StatusBadge> : null}
        </span>
        <span className="text-text-muted text-body-dense block font-normal">
          {t.rich('started', momentValues(s.createdAt))}
        </span>
        {s.ipAddress === null || s.ipAddress === '' ? null : (
          <span className="text-text-muted text-body-dense block font-normal break-all">
            {t('address', { address: s.ipAddress })}
          </span>
        )}
      </>
    ),
  };
  const lastUsed = {
    id: 'lastUsed',
    header: p('columns.lastUsed'),
    cell: (s: SessionDto) => <DateTime value={s.lastSeenAt ?? s.createdAt} />,
  };

  return (
    <Section title={p('signedInOn')}>
      <FailureMessage failure={failure} />
      {data === undefined ? null : current.length === 0 ? (
        <p className="text-text-muted">{p('notSignedIn')}</p>
      ) : (
        <PlainTable
          caption={p('signedInOn')}
          rows={current}
          rowKey={(s) => s.id}
          columns={[device, lastUsed]}
          {...(user.canChangeAccess
            ? {
                actions: {
                  label: p('columns.action'),
                  cell: (s: SessionDto) =>
                    s.id === currentId ? null : (
                      <Button
                        ref={buttons.ref(s.id)}
                        variant="secondary"
                        size="sm"
                        aria-label={t('signOutLabel', { device: deviceName(s.userAgent) })}
                        onClick={() => {
                          setEnding(s);
                        }}
                      >
                        {t('signOut')}
                      </Button>
                    ),
                },
              }
            : {})}
        />
      )}
      {ended.length === 0 ? null : (
        <Fold title={p('earlier')} count={ended.length}>
          <PlainTable
            caption={p('earlierCaption')}
            rows={ended}
            rowKey={(s) => s.id}
            columns={[
              device,
              lastUsed,
              {
                id: 'ended',
                header: p('columns.ended'),
                cell: (s) => (
                  <>
                    {s.revokedReason === null
                      ? t('reason.timedOut')
                      : t(`reason.${s.revokedReason}`)}
                    {s.revokedAt === null ? null : (
                      <span className="text-text-muted text-body-dense block">
                        <DateTime value={s.revokedAt} />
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
        <EndSession
          session={ending}
          device={deviceName(ending.userAgent)}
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

function EndSession({
  session,
  device,
  name,
  returnFocusTo,
  onClose,
}: {
  session: SessionDto;
  device: string;
  name: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('users.sessions');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(revokeSession);
  const refusal = useFailureSentence(failure);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={t('question', { device })}
      detail={t('questionDetail', { name })}
      confirmLabel={t('signOut')}
      keepLabel={t('keep')}
      pending={pending}
      error={refusal}
      onConfirm={() => {
        run({ sessionId: session.id }, () => {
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
