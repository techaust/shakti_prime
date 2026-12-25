'use client';

import type { ChangedMeanwhile } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import type { CommandFailure } from '../screens/use-command';
import { ActFailure } from './act-failure';

/**
 * Why a form saved as a whole was refused. When somebody else changed what it was opened on, their
 * name and what they changed, and a button that shows it as it now is: the page keys the form by
 * what it opens on, so the form starts again from there. Every other refusal says its own words.
 */
export function FormRefusal({
  failure,
  fieldName,
}: {
  failure: CommandFailure | undefined;
  /** The label of a changed field, by its key. */
  fieldName: (field: string) => string;
}) {
  if (failure?.changed === undefined) return <ActFailure failure={failure} underForm />;
  return <Changed key={failure.attempt} changed={failure.changed} fieldName={fieldName} />;
}

function Changed({
  changed: { by, self, things },
  fieldName,
}: {
  changed: ChangedMeanwhile;
  fieldName: (field: string) => string;
}) {
  const t = useTranslations('projects.meanwhile');
  const router = useRouter();
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    words.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const names = (how: 'added' | 'removed' | 'changed') =>
    things
      .filter((thing) => thing.how === how)
      .map(({ name, field }) => name ?? (field === undefined ? t('aPerson') : fieldName(field)));
  const parts = (['changed', 'added', 'removed'] as const).flatMap((how) => {
    const found = names(how);
    return found.length === 0 ? [] : [t(how, { names: found.join(', ') })];
  });
  const who =
    by.length > 0 ? t('by', { names: by.join(', ') }) : t(self ? 'byYourself' : 'bySomeone');
  return (
    <div ref={words} className="flex flex-col items-start gap-3">
      <p role="alert" className="text-danger">
        {[who, ...parts, t('notSaved')].join(' ')}
      </p>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          router.refresh();
        }}
      >
        {t('showNow')}
      </Button>
    </div>
  );
}
