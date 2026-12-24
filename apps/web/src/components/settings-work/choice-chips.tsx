'use client';

import { toast } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';

export interface Choice {
  value: string;
  label: string;
  /** The address that shows it. */
  href: string;
}

/**
 * One of a few under a setting's tabs: a business line, a kind of installation. The address holds
 * the choice, so Back and a kept link show it again. The chip pressed is marked at once, while its
 * page is on its way.
 */
export function ChoiceChips({
  legend,
  name,
  value,
  choices,
}: {
  legend: string;
  name: string;
  value: string;
  choices: readonly Choice[];
}) {
  const t = useTranslations('settingsWork');
  const router = useRouter();
  const [shown, show] = useOptimistic(value);
  const [pending, start] = useTransition();
  return (
    <div aria-busy={pending || undefined}>
      <RadioField
        look="chips"
        legend={legend}
        legendHidden
        name={name}
        value={shown}
        options={choices}
        onValueChange={(next) => {
          const href = choices.find((c) => c.value === next)?.href;
          if (href === undefined) return;
          if (!window.navigator.onLine) {
            toast.error(t('offline'));
            return;
          }
          start(() => {
            show(next);
            router.push(href as Route, { scroll: false });
          });
        }}
      />
    </div>
  );
}
