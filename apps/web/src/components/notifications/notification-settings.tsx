'use client';

import type { NoticePreferenceDto, NotificationSettingsDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { Checkbox } from '@shakti/ui/checkbox';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { saveNotificationSettings } from '../../actions/notifications';
import { clockTime } from '../../screens/clock-time';
import { byGroup } from '../../screens/notice-kinds';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

const FORM = 'notification-settings';
const FIELDS = ['quietFrom', 'quietTo'] as const;

/**
 * Settings › Notifications (docs/03-roadmap-appendix/phase1.md §8.1): the kinds of notice this person can be
 * told of, in groups, each with whether it shows under the bell and whether it also comes as an
 * alert, and the quiet hours in which no alert is sent. Saved together, through
 * `notifications.preferences.set`, which keeps the kinds not shown here as they were. Save and the
 * number of changes stay in sight, and leaving with some unsaved asks first.
 */
export function NotificationSettingsForm({
  saved,
  children,
}: {
  saved: NotificationSettingsDto;
  /** What takes effect at once and is no part of the form: the alerts on this device. */
  children: ReactNode;
}) {
  const t = useTranslations('notifications.settings');
  const kinds = useTranslations('notifications.types');
  const [kept, setKept] = useState(saved);
  const [types, setTypes] = useState<NoticePreferenceDto[]>(saved.types);
  const [quiet, setQuiet] = useState(timesOf(saved));
  const [notATime, setNotATime] = useState<(typeof FIELDS)[number] | undefined>();
  const { run, pending, failure } = useCommand(saveNotificationSettings);
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const changes = changesOf({ kept, types, quiet });
  const guard = useLeaveGuard(changes > 0);

  function put(settings: NotificationSettingsDto) {
    setKept(settings);
    setTypes(settings.types);
    setQuiet(timesOf(settings));
    setNotATime(undefined);
  }

  function toggle(type: NoticePreferenceDto['type'], field: 'inApp' | 'push', value: boolean) {
    setTypes((all) => all.map((row) => (row.type === type ? { ...row, [field]: value } : row)));
  }

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const times = { quietFrom: clockTime(quiet.quietFrom), quietTo: clockTime(quiet.quietTo) };
    const wrong = FIELDS.find((name) => times[name] === undefined);
    setNotATime(wrong);
    if (wrong !== undefined) {
      const box = event.currentTarget.elements.namedItem(wrong);
      if (box instanceof HTMLElement) box.focus();
      return;
    }
    const time = (value: string | undefined) => (value === '' ? null : (value ?? null));
    run({ types, quietFrom: time(times.quietFrom), quietTo: time(times.quietTo) }, (next) => {
      put(next);
      toast.success(t('saved'));
    });
  }

  /** One of the two times, typed on the 24-hour clock whatever the device shows. */
  const timeBox = (name: (typeof FIELDS)[number], id: string) => (
    <Field
      id={id}
      label={t(name)}
      error={notATime === name ? t('quietNotATime') : fieldError(name)}
    >
      <Input
        className="max-w-28"
        name={name}
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        value={quiet[name]}
        onChange={(e) => {
          const { value } = e.currentTarget;
          setQuiet((all) => ({ ...all, [name]: value }));
        }}
        // Shown as it will be saved: "930" becomes 09:30 as the box is left.
        onBlur={() => {
          const time = clockTime(quiet[name]);
          if (time !== undefined) setQuiet((all) => ({ ...all, [name]: time }));
        }}
      />
    </Field>
  );

  return (
    <FormPage
      title={t('title')}
      description={t('intro')}
      changes={changes}
      failure={formFailure}
      save={
        <Button type="submit" form={FORM} pending={pending}>
          {t('save')}
        </Button>
      }
      cancel={
        changes === 0 ? undefined : (
          <Button
            variant="secondary"
            onClick={() => {
              put(kept);
              // This button goes with the changes; the keyboard's place is then the first box.
              document.getElementById(FORM)?.querySelector('input')?.focus();
            }}
          >
            {t('undo')}
          </Button>
        )
      }
    >
      {guard.question}
      <form id={FORM} onSubmit={submit} className="flex flex-col gap-8" noValidate>
        {/* The two columns take a quarter of the screen at most, so that with large text on a small
            phone the names break and nothing moves sideways. What each column is stays in sight. */}
        <table className="w-full table-fixed">
          <caption className="sr-only">{t('kindsCaption')}</caption>
          <thead className="text-text-muted text-body-dense bg-surface top-topbar form-head:top-[calc(var(--topbar-height)+var(--page-header-room,0px))] sticky z-10">
            <tr>
              <th scope="col" className="py-2 text-left font-medium">
                <span className="sr-only">{t('kind')}</span>
              </th>
              <th scope="col" className="w-[min(5rem,25vw)] py-2 text-center font-medium">
                {t('inApp')}
              </th>
              <th scope="col" className="w-[min(5rem,25vw)] py-2 text-center font-medium">
                {t('pushColumn')}
              </th>
            </tr>
          </thead>
          {byGroup(types).map(({ group, rows }) => (
            <tbody key={group}>
              <tr>
                <th scope="rowgroup" colSpan={3} className="text-h3 pt-4 pb-1.5 text-left">
                  {t(`groups.${group}`)}
                </th>
              </tr>
              {rows.map((row) => {
                const kind = kinds(row.type);
                return (
                  <tr key={row.type} className="border-border border-t">
                    <th scope="row" className="py-1.5 pr-3 text-left font-normal wrap-anywhere">
                      {kind}
                    </th>
                    <TickCell
                      label={t('inAppLabel', { kind })}
                      checked={row.inApp}
                      onChange={(value) => {
                        toggle(row.type, 'inApp', value);
                      }}
                    />
                    <TickCell
                      label={t('pushLabel', { kind })}
                      checked={row.push}
                      onChange={(value) => {
                        toggle(row.type, 'push', value);
                      }}
                    />
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
        <section aria-labelledby="quiet-hours" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="quiet-hours" className="text-h3">
              {t('quietHeading')}
            </h2>
            <p className="text-text-muted">{t('quietIntro')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {timeBox('quietFrom', 'quiet-from')}
            {timeBox('quietTo', 'quiet-to')}
          </div>
        </section>
      </form>
      {children}
    </FormPage>
  );
}

const timesOf = (settings: NotificationSettingsDto) => ({
  quietFrom: settings.quietFrom ?? '',
  quietTo: settings.quietTo ?? '',
});

/** How many switches and times differ from what is kept; a time typed another way does not. */
function changesOf({
  kept,
  types,
  quiet,
}: {
  kept: NotificationSettingsDto;
  types: readonly NoticePreferenceDto[];
  quiet: ReturnType<typeof timesOf>;
}): number {
  const before = timesOf(kept);
  const switches = types.flatMap((row) => {
    const was = kept.types.find((k) => k.type === row.type);
    return [row.inApp !== was?.inApp, row.push !== was?.push];
  });
  const times = FIELDS.map((name) => (clockTime(quiet[name]) ?? quiet[name]) !== before[name]);
  return [...switches, ...times].filter(Boolean).length;
}

/** A tick box in its cell; on a phone the whole cell can be pressed. */
function TickCell({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <td className="p-0">
      {/* Clear of the names of the columns, which stay in sight over it. */}
      <label className="[&_input]:scroll-mt-14 min-h-control max-md:min-h-control-phone flex cursor-pointer items-center justify-center">
        <Checkbox
          aria-label={label}
          checked={checked}
          onChange={(e) => {
            onChange(e.currentTarget.checked);
          }}
        />
      </label>
    </td>
  );
}
