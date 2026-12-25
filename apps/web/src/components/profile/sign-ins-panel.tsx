'use client';

import type { OwnSignInsDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DateTime, momentValues } from '../date-time';
import { useDeviceName } from '../users/device-name';
import type { Ending } from './sign-out-form';
import { onDemand } from '../companies/on-demand';

/**
 * The dialog loads on first use: the profile carries none of its code, nor the dialog's and the
 * toasts' libraries, until a Sign out is pressed (as the shell's menus and toasts load late).
 */
const SignOutDialog = onDemand(
  () => import('./sign-out-form').then((m) => m.SignOutDialog),
  (props) => {
    props.onClose();
  },
);

const DETAIL = 'text-text-muted text-body-dense block font-normal';

/**
 * The person's own live sign-ins (SR1-L1): browsers newest first, this one marked and kept (the
 * profile menu's Sign out ends it), then field app phones. Sign out opens a dialog that asks for
 * the current password; the row goes once the server has signed the device out.
 */
export function SignInsPanel({ initial }: { initial: OwnSignInsDto }) {
  const t = useTranslations('profile.signIns');
  const deviceName = useDeviceName();
  const [sessions, setSessions] = useState(initial.sessions);
  const [phones, setPhones] = useState(initial.phones);
  const [ending, setEnding] = useState<Ending | undefined>();
  const others = sessions.filter((s) => !s.current);
  const signOut = (device: string, onSignOut: (device: string) => void) => (
    <Button
      variant="secondary"
      size="sm"
      aria-label={t('signOutLabel', { device })}
      onClick={() => {
        onSignOut(device);
      }}
    >
      {t('signOut')}
    </Button>
  );

  return (
    <>
      <Section title={t('websiteHeading')} level={3}>
        <PlainTable
          caption={t('websiteHeading')}
          rows={sessions}
          rowKey={(s) => s.id}
          columns={[
            {
              id: 'device',
              header: t('device'),
              primary: true,
              cell: (s) => (
                <>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{deviceName(s.userAgent)}</span>
                    {s.current ? <StatusBadge tone="info">{t('thisDevice')}</StatusBadge> : null}
                  </span>
                  <span className={DETAIL}>{t.rich('started', momentValues(s.createdAt))}</span>
                  {s.ipAddress === null || s.ipAddress === '' ? null : (
                    <span className={`${DETAIL} break-all`}>
                      {t('address', { address: s.ipAddress })}
                    </span>
                  )}
                </>
              ),
            },
            {
              id: 'lastUse',
              header: t('lastUse'),
              cell: (s) => <DateTime value={s.lastSeenAt ?? s.createdAt} />,
            },
          ]}
          actions={{
            label: t('action'),
            // The profile menu's Sign out ends this one.
            cell: (s) =>
              s.current
                ? null
                : signOut(deviceName(s.userAgent), (device) => {
                    setEnding({ kind: 'session', id: s.id, device });
                  }),
          }}
        />
        {others.length === 0 ? <p className="text-text-muted">{t('noOtherSessions')}</p> : null}
      </Section>
      <Section title={t('phonesHeading')} level={3}>
        {phones.length === 0 ? (
          <p className="text-text-muted">{t('noPhones')}</p>
        ) : (
          <PlainTable
            caption={t('phonesHeading')}
            rows={phones}
            rowKey={(p) => p.id}
            columns={[
              {
                id: 'device',
                header: t('device'),
                primary: true,
                cell: (p) => (
                  <>
                    <span className="font-semibold">{p.name ?? t('phone')}</span>
                    <span className={DETAIL}>{t.rich('started', momentValues(p.signedInAt))}</span>
                  </>
                ),
              },
              {
                id: 'lastUse',
                header: t('lastUse'),
                cell: (p) => <DateTime value={p.lastSeenAt ?? p.signedInAt} />,
              },
            ]}
            actions={{
              label: t('action'),
              cell: (p) =>
                signOut(p.name ?? t('phone'), (device) => {
                  setEnding({ kind: 'phone', id: p.id, device });
                }),
            }}
          />
        )}
      </Section>
      {ending === undefined ? null : (
        <SignOutDialog
          key={`${ending.kind}:${ending.id}`}
          ending={ending}
          onClose={() => {
            setEnding(undefined);
          }}
          onDone={() => {
            if (ending.kind === 'session') {
              setSessions((all) => all.filter((s) => s.id !== ending.id));
            } else {
              setPhones((all) => all.filter((p) => p.id !== ending.id));
            }
            setEnding(undefined);
          }}
        />
      )}
    </>
  );
}
