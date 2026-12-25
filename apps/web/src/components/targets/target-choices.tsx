'use client';

import type { TargetPeriod } from '@shakti/contracts';
import { Select, toast } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useOptimistic, useTransition } from 'react';
import { targetsAddress, type TargetsChosen } from '../../screens/target-address';
import { askBeforeLeaving } from '../screens/unsaved';

/**
 * Whose targets the grid shows, and whether of this period or the next (docs/08-design-system.md §6).
 * Each applies at once and stands in the address. Targets typed and not saved are asked about
 * first, since another company or period is another grid.
 */
export function TargetChoices({
  chosen,
  companies,
}: {
  chosen: TargetsChosen;
  /** The companies to choose between; none for a person of one. */
  companies: readonly { value: string; label: string }[];
}) {
  const t = useTranslations('targets.choices');
  const id = useId();
  const router = useRouter();
  const [, start] = useTransition();
  const [shown, setShown] = useOptimistic(chosen);
  const length: TargetPeriod = chosen.period;
  const ask = (change: Partial<TargetsChosen>) => {
    // With no signal the browser would leave the page for its own error; the grid stays instead.
    if (!navigator.onLine) {
      toast.error(t('offline'));
      return;
    }
    const next = { ...shown, ...change };
    askBeforeLeaving(() => {
      start(() => {
        setShown(next);
        router.replace(targetsAddress(next), { scroll: false });
      });
    });
  };
  return (
    <div role="group" aria-label={t('label')} className="flex flex-wrap items-center gap-2">
      {companies.length < 2 ? null : (
        <span className="flex w-auto max-w-56">
          <Select
            aria-label={t('company')}
            value={shown.company}
            onChange={(event) => {
              ask({ company: event.target.value });
            }}
          >
            {companies.map((company) => (
              <option key={company.value} value={company.value}>
                {company.label}
              </option>
            ))}
          </Select>
        </span>
      )}
      <RadioField
        legend={t('when')}
        legendHidden
        look="chips"
        name={`${id}-when`}
        value={shown.which}
        options={[
          { value: 'current', label: t(`current.${length}`) },
          { value: 'next', label: t(`next.${length}`) },
        ]}
        onValueChange={(which) => {
          ask({ which });
        }}
      />
    </div>
  );
}
