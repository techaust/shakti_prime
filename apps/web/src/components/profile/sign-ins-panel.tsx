'use client';

import type { OwnPhoneDto, OwnSessionDto, OwnSignInsDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  PasswordInput,
  StatusBadge,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { endOwnSession, signOutOwnPhone } from '../../actions/sign-ins';
import { formatDateTime } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useDeviceName } from '../users/sessions-sheet';

/** The sign-in being signed out: a browser or a phone, with its name as the person reads it. */
type Ending =
  { kind: 'session'; id: string; device: string } | { kind: 'phone'; id: string; device: string };

/**
 * The person's own live sign-ins (SR1-L1): browsers newest first, this one marked and kept (the
 * profile menu's Sign out ends it), then field app phones. Sign out opens a dialog that asks for
 * the current password; the row goes once the server has signed the device out.
 */
export function SignInsPanel({ initial }: { initial: OwnSignInsDto }) {
  const t = useTranslations('profile.signIns');
  const common = useTranslations('common');
  const deviceName = useDeviceName();
  const [sessions, setSessions] = useState(initial.sessions);
  const [phones, setPhones] = useState(initial.phones);
  const [ending, setEnding] = useState<Ending | undefined>();
  const others = sessions.filter((s) => !s.current);

  return (
    <>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{t('websiteHeading')}</h3>
        <ul className="flex flex-col gap-3">
          {sessions.map((s) => (
            <SessionRow
              key={s.id}
              session={s}
              device={deviceName(s.userAgent)}
              onSignOut={(device) => {
                setEnding({ kind: 'session', id: s.id, device });
              }}
            />
          ))}
        </ul>
        {others.length === 0 ? (
          <p className="text-text-muted text-sm">{t('noOtherSessions')}</p>
        ) : null}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{t('phonesHeading')}</h3>
        {phones.length === 0 ? (
          <p className="text-text-muted text-sm">{t('noPhones')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {phones.map((p) => (
              <PhoneRow
                key={p.id}
                phone={p}
                onSignOut={(device) => {
                  setEnding({ kind: 'phone', id: p.id, device });
                }}
              />
            ))}
          </ul>
        )}
      </div>
      <Dialog
        open={ending !== undefined}
        onOpenChange={(open) => {
          if (!open) setEnding(undefined);
        }}
      >
        {ending === undefined ? null : (
          <DialogContent closeLabel={common('close')}>
            <SignOutForm
              key={`${ending.kind}:${ending.id}`}
              ending={ending}
              onCancel={() => {
                setEnding(undefined);
              }}
              onDone={() => {
                if (ending.kind === 'session') {
                  setSessions((all) => all.filter((s) => s.id !== ending.id));
                  toast.success(t('doneSession'));
                } else {
                  setPhones((all) => all.filter((p) => p.id !== ending.id));
                  toast.success(t('donePhone'));
                }
                setEnding(undefined);
              }}
            />
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

function SessionRow({
  session,
  device,
  onSignOut,
}: {
  session: OwnSessionDto;
  device: string;
  onSignOut: (device: string) => void;
}) {
  const t = useTranslations('profile.signIns');
  return (
    <li className="border-border flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{device}</span>
        {session.current ? <StatusBadge tone="info">{t('thisDevice')}</StatusBadge> : null}
      </div>
      <div className="text-text-muted flex flex-col gap-1 text-sm">
        <p>{t('started', { time: formatDateTime(session.createdAt) })}</p>
        {session.lastSeenAt === null ? null : (
          <p>{t('lastSeen', { time: formatDateTime(session.lastSeenAt) })}</p>
        )}
        {session.ipAddress === null ? null : (
          <p className="break-all">{t('address', { address: session.ipAddress })}</p>
        )}
      </div>
      {session.current ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          aria-label={t('signOutLabel', { device })}
          onClick={() => {
            onSignOut(device);
          }}
        >
          {t('signOut')}
        </Button>
      )}
    </li>
  );
}

function PhoneRow({
  phone,
  onSignOut,
}: {
  phone: OwnPhoneDto;
  onSignOut: (device: string) => void;
}) {
  const t = useTranslations('profile.signIns');
  const device = phone.name ?? t('phone');
  return (
    <li className="border-border flex flex-col gap-2 rounded-lg border p-4">
      <span className="font-medium">{device}</span>
      <div className="text-text-muted flex flex-col gap-1 text-sm">
        <p>{t('started', { time: formatDateTime(phone.signedInAt) })}</p>
        {phone.lastSeenAt === null ? null : (
          <p>{t('lastUsed', { time: formatDateTime(phone.lastSeenAt) })}</p>
        )}
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        aria-label={t('signOutLabel', { device })}
        onClick={() => {
          onSignOut(device);
        }}
      >
        {t('signOut')}
      </Button>
    </li>
  );
}

/** Asks for the current password, then signs the browser or phone out. */
function SignOutForm({
  ending,
  onCancel,
  onDone,
}: {
  ending: Ending;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('profile.signIns');
  const common = useTranslations('common');
  const fields = useTranslations('fields');
  const session = useCommand(endOwnSession);
  const phone = useCommand(signOutOwnPhone);
  const { pending, failure } = ending.kind === 'session' ? session : phone;
  const [password, setPassword] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (ending.kind === 'session') {
          session.run({ sessionId: ending.id, currentPassword: password }, onDone);
        } else {
          phone.run({ id: ending.id, currentPassword: password }, onDone);
        }
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>{t('confirmTitle', { device: ending.device })}</DialogTitle>
        <DialogDescription>{t('confirmIntro')}</DialogDescription>
      </DialogHeader>
      <Field id="sign-out-password" label={t('password')}>
        <PasswordInput
          name="currentPassword"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => {
            setPassword(e.currentTarget.value);
          }}
          showLabel={fields('password.show')}
        />
      </Field>
      <FailureMessage failure={failure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" variant="danger" pending={pending}>
          {t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
