'use client';

import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { scheduleHref, type ScheduleAddress } from '../../screens/schedule';

/**
 * The company whose visits are shown, where several are chosen in the top bar: the board, the crews
 * and the clashes are one company's. Each says how many projects wait for a visit there.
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
  return (
    <RadioField
      legend={t('legend')}
      legendHidden
      name="schedule-company"
      look="chips"
      value={chosen}
      onValueChange={(value) => {
        startTransition(() => {
          choose(value);
          // One engineer's rows are of the company they work for.
          const who = address.who === 'crews' ? address.who : undefined;
          router.push(scheduleHref({ ...address, entityId: Number(value), who }), {
            scroll: false,
          });
        });
      }}
      options={companies.map((company) => ({
        value: String(company.id),
        label:
          company.waiting === undefined ? (
            company.name
          ) : (
            <>
              {company.name}{' '}
              <span data-dynamic className="text-text-muted text-body-dense font-normal">
                {t('waiting', { count: company.waiting })}
              </span>
            </>
          ),
      }))}
    />
  );
}
