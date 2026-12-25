'use client';

import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import type { CommandFailure } from '../screens/use-command';

/** Its code comes with a read that failed, so a page that was read does not carry it. */
const Failed = dynamic(() => import('../screens/read-failed').then((m) => m.ReadFailed));

/** A part of a projects page that the server could not read, with the way to read it again. */
export function ReadFailed({ failure }: { failure: CommandFailure | undefined }) {
  const t = useTranslations('projects.failed');
  return <Failed title={t('title')} failure={failure ?? { error: 'internal', attempt: 1 }} />;
}
