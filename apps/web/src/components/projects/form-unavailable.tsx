import { EmptyState } from '@shakti/ui';
import { NotYoursIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import type { ActionResult } from '../../actions/result';
import { firstFailure } from '../../screens/result';
import { Page } from '../shell/page';
import type { PageBack } from '../shell/page-header-parts';
import { ReadFailed } from './read-failed';

/**
 * One of a project's own pages with nothing to fill in: it could not be read, it is not the
 * reader's, or the project has moved on since the link was made. The way back stands above it.
 */
export function FormUnavailable({
  title,
  back,
  failed,
  why,
}: {
  title: string;
  back?: PageBack;
  failed?: ActionResult<unknown>;
  why?: 'notYours' | 'noAnswer' | 'noApprovals' | 'ended';
}) {
  const t = useTranslations('projects');
  return (
    <Page title={title} width="form" back={back ?? { href: '/projects', label: t('title') }}>
      {failed === undefined || why !== undefined ? (
        <EmptyState
          icon={<NotYoursIcon />}
          title={t(`unavailable.${why ?? 'ended'}.title`)}
          message={t(`unavailable.${why ?? 'ended'}.message`)}
        />
      ) : (
        <ReadFailed failure={firstFailure(failed)} />
      )}
    </Page>
  );
}
