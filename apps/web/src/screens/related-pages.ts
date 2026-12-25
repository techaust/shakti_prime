import type { RelatedPage } from '../components/assistants/related-pages';
import { navRequires } from '../nav';
import type { ScreenAccess } from './access';

const NAV = {
  files: 'knowledge',
  playbook: 'knowledge-playbook',
  ask: 'ask',
} as const satisfies Record<RelatedPage, string>;

/** The pages beside this one that the caller may open, for the line at its head. */
export const relatedPages = (can: ScreenAccess['can'], here: RelatedPage): RelatedPage[] =>
  (['files', 'playbook', 'ask'] as const).filter(
    (page) => page !== here && navRequires(NAV[page]).every((g) => can(g.key, g.scope)),
  );
