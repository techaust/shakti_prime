'use client';

import { Select } from '@shakti/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { askBeforeLeaving } from '../screens/unsaved';

/** One choice of the box, with the address it opens. */
export interface CompanyChoice {
  value: string;
  label: string;
  href: Route;
}

/**
 * Which company a page is about, kept in the address, so the way back and a link open the same one.
 * What is typed and not saved is asked about first.
 */
export function CompanyBox({
  label,
  value,
  choices,
}: {
  label: string;
  value: string;
  choices: readonly CompanyChoice[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [shown, show] = useOptimistic(value);
  return (
    <div className="flex w-full max-w-72">
      <Select
        aria-label={label}
        value={shown}
        onChange={(event) => {
          const choice = choices.find((c) => c.value === event.target.value);
          if (choice === undefined) return;
          askBeforeLeaving(() => {
            startTransition(() => {
              show(choice.value);
              router.push(choice.href);
            });
          });
        }}
      >
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
