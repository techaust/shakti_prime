'use client';

import { Button, Field, Input, StatusBadge, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';

const DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
const TIMES = { opens: '09:00', breakFrom: '13:00', breakUntil: '14:00', closes: '18:00' } as const;
const TIME_KEYS = Object.keys(TIMES) as (keyof typeof TIMES)[];

/**
 * The page of a form on the design preview: its header in sight, the count of what is not saved, Save
 * and the way back, and on a phone their bar at the foot. Its 30 boxes are more than a screen holds.
 */
export function FormPreview({ tabs }: { tabs: ReactNode }) {
  const t = useTranslations('design.form');
  const [saved, setSaved] = useState<Readonly<Record<string, string>>>(() => ({
    name: t('nameStart'),
    phone: '',
    ...Object.fromEntries(
      DAYS.flatMap((day) => TIME_KEYS.map((time) => [`${day}-${time}`, TIMES[time]])),
    ),
  }));
  const [typed, setTyped] = useState(saved);
  const changes = Object.keys(saved).filter((name) => typed[name] !== saved[name]).length;
  const guard = useLeaveGuard(changes > 0);
  const box = (name: string, label: string) => (
    <Field key={name} id={`form-${name}`} label={label}>
      <Input
        value={typed[name]}
        onChange={(event) => {
          const { value } = event.target;
          setTyped((before) => ({ ...before, [name]: value }));
        }}
      />
    </Field>
  );
  return (
    <FormPage
      title={t('title')}
      description={t('intro')}
      back={{ href: '/design?view=parts', label: t('back') }}
      badge={<StatusBadge tone="success">{t('state')}</StatusBadge>}
      tabs={tabs}
      changes={changes}
      note={t('note')}
      failure={undefined}
      cancel={
        <Button
          variant="secondary"
          aria-disabled={changes === 0 || undefined}
          onClick={() => {
            setTyped(saved);
          }}
        >
          {t('cancel')}
        </Button>
      }
      save={
        <Button
          aria-disabled={changes === 0 || undefined}
          onClick={() => {
            if (changes === 0) return;
            setSaved(typed);
            toast.success(t('saved'));
          }}
        >
          {t('save')}
        </Button>
      }
    >
      {box('name', t('name'))}
      {box('phone', t('phone'))}
      {DAYS.map((day) => (
        <fieldset key={day} className="flex flex-col gap-4">
          <legend className="text-h3 mb-3">{t(`days.${day}`)}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {TIME_KEYS.map((time) => box(`${day}-${time}`, t(time)))}
          </div>
        </fieldset>
      ))}
      {guard.question}
    </FormPage>
  );
}
