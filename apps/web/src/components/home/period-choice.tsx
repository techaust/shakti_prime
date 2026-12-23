'use client';

import { RadioField } from '@shakti/ui/radio-field';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';

/** The period a table is over: a choice of a few words, kept in the address. */
export function PeriodChoice({
  legend,
  value,
  options,
}: {
  legend: string;
  value: string;
  options: readonly { value: string; label: string; href: Route }[];
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [chosen, choose] = useOptimistic(value);
  return (
    <RadioField
      legend={legend}
      legendHidden
      name="home-period"
      look="chips"
      value={chosen}
      options={options}
      onValueChange={(next) => {
        const to = options.find((o) => o.value === next);
        if (to === undefined) return;
        start(() => {
          choose(next);
          router.push(to.href, { scroll: false });
        });
      }}
    />
  );
}
