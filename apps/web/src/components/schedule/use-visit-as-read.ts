'use client';

import type { PlannedSlotAsRead } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { formatDateTime } from '../../screens/format';
import { plannedAsRead } from '../../screens/schedule';
import { useAsRead, type AsReadWords } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';
import type { Names } from './use-conflict-words';

/**
 * How each fact of a planned visit is said when it changed since the page was read. Who goes is
 * shown where the page knows everybody it could be (`who`), else it is only named, and the page is
 * opened again.
 */
export function useVisitFacts(who?: {
  names: Names;
  crews: Names;
}): AsReadWords<PlannedSlotAsRead> {
  const t = useTranslations('schedule');
  const by = (names: Names | undefined) =>
    names === undefined ? {} : { show: (id: string | null) => names[id ?? ''] ?? t('someone') };
  return {
    startsAt: { label: t('read.startsAt'), show: formatDateTime },
    endsAt: { label: t('read.endsAt'), show: formatDateTime },
    engineerId: { label: t('read.engineer'), ...by(who?.names) },
    crewId: { label: t('read.crew'), ...by(who?.crews) },
    state: { label: t('read.state'), show: (state) => t(`states.${state}`) },
  };
}

/**
 * The facts of a visit a question was asked on, sent with its answer (`seen`), and what the question
 * shows when a colleague changed one of them meanwhile. They are the ones it opened with: mount the
 * question when it opens.
 */
export function useVisitAsRead(visit: PlannedSlotAsRead, who?: { names: Names; crews: Names }) {
  const [opened] = useState(() => plannedAsRead(visit));
  const [failure, setFailure] = useState<CommandFailure | undefined>();
  const { seen, changed } = useAsRead(opened, failure, useVisitFacts(who));
  /** Somebody else goes now than the page names: a sentence with the name is no longer true. */
  const othersGo = changed?.facts.some(({ id }) => id === 'engineerId' || id === 'crewId') === true;
  return { seen, changed, othersGo, onFailed: setFailure };
}
