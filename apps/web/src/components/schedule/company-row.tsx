'use client';

import { Select } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { scheduleHref, type ScheduleAddress } from '../../screens/schedule';

/**
 * The company whose visits are shown, where several are chosen in the top bar: the board, the crews
 * and the clashes are one company's. Each says how many projects wait for a visit there. On a phone
 * it is one box, since the buttons would fill half the screen above the day.
 */
export function CompanyRow({
  address,
  companies,
}: {
  address: ScheduleAddress;
  companies: readonly { id: number; name: string; waiting: number | undefined }[];
}) {
  const t = useTranslations('schedule.company');
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [chosen, choose] = useOptimistic(String(address.entityId));
  const show = (value: string) => {
    startTransition(() => {
      choose(value);
      // One engineer's rows are of the company they work for.
      const who = address.who === 'crews' ? address.who : undefined;
      router.push(scheduleHref({ ...address, entityId: Number(value), who }), { scroll: false });
    });
  };
  return (
    <>
      <div className="md:hidden">
        <Select
          aria-label={t('legend')}
          value={chosen}
          onChange={(event) => {
            show(event.currentTarget.value);
          }}
        >
          {companies.map(({ id, name, waiting }) => (
            <option key={id} value={String(id)}>
              {waiting === undefined ? name : t('option', { company: name, count: waiting })}
            </option>
          ))}
        </Select>
      </div>
      <div className="max-md:hidden">
        <RadioField
          legend={t('legend')}
          legendHidden
          name="schedule-company"
          look="chips"
          value={chosen}
          onValueChange={show}
          options={companies.map(({ id, name, waiting }) => ({
            value: String(id),
            label:
              waiting === undefined ? (
                name
              ) : (
                <>
                  {name}{' '}
                  <span data-dynamic className="text-text-muted text-body-dense font-normal">
                    {t('waiting', { count: waiting })}
                  </span>
                </>
              ),
          }))}
        />
      </div>
    </>
  );
}
