import { Notice } from '../components/ui';
import { t } from '../i18n';
import type { Draft } from './drafts';

/** Says that what is typed is not on the phone yet, for as long as the last write is refused. */
export function NotKept({ draft }: { draft: Pick<Draft<object>, 'unkept'> }) {
  return draft.unkept ? <Notice>{t('drafts.notKept')}</Notice> : null;
}
