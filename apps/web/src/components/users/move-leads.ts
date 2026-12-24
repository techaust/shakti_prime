'use client';

import type { ReassignAllDto, UserDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

// Apart from the form itself (`MoveLeadsForm`), so that a page which opens it on demand does not
// download it with the page.

type Companies = readonly { id: number; name: string }[];

/** What to tell a manager once the leads have moved: how many, and what is left behind. */
export function useMoveLeadsNotice(): (result: ReassignAllDto, name: string) => string {
  const t = useTranslations('users.moveLeadsDialog');
  return (result, name) => {
    // Whoever sees a part of the leads only is never told that there were none, nor whose the rest are.
    if (result.teamOnly && result.moved === 0) return t('noneSeen', { name });
    const done = t('done', { count: result.moved, remaining: result.remaining, name });
    return result.teamOnly ? `${done} ${t('doneSeenOnly', { name })}` : done;
  };
}

/**
 * The companies to move a person's leads in: the ones they work in first, then the others being
 * viewed, where they can still own leads from before they lost their role there.
 */
export function moveLeadsCompanies(user: UserDto, companies: Companies): Companies {
  const worksIn = (c: { id: number }) => user.entityRoles.some((r) => r.entityId === c.id);
  return [...companies.filter(worksIn), ...companies.filter((c) => !worksIn(c))];
}
