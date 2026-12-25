import { ListSkeleton } from '@shakti/ui/skeletons';
import { getTranslations } from 'next-intl/server';
import { Suspense, type ReactNode } from 'react';
import type { CommandFailure } from '../screens/use-command';
import type en from '../../../messages/en.json';
import { PartFailed } from './part-failed';

export type PartName = keyof (typeof en)['home']['part']['names'];

/**
 * One part of Home (docs/runs/phase7/vs-home.md, point 2): it comes when its own reads have
 * answered, with a grey shape in its place until then, and holds no other part back.
 */
export async function HomePart({
  part,
  rows = 3,
  children,
}: {
  part: PartName;
  /** How many lines the grey shape has, near what the part will hold. */
  rows?: number;
  children: ReactNode;
}) {
  const t = await getTranslations('home.part');
  return (
    <Suspense
      fallback={<ListSkeleton label={t('loading', { part: t(`names.${part}`) })} rows={rows} />}
    >
      {children}
    </Suspense>
  );
}

/** What stands where a part could not be read: what is missing, and "Try again". */
export async function FailedPart({
  part,
  failure,
}: {
  part: PartName;
  failure: Pick<CommandFailure, 'reference'> | undefined;
}) {
  const t = await getTranslations('home.part');
  const app = await getTranslations('app');
  const reference = failure?.reference;
  return (
    <PartFailed
      title={t('failed', { part: t(`names.${part}`) })}
      detail={t('rest')}
      reference={reference === undefined ? undefined : app('reference', { reference })}
      again={t('again')}
    />
  );
}
