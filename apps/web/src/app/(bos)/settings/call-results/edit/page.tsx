import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listDispositions } from '../../../../../actions/crm-settings';
import { OutcomesForm } from '../../../../../components/pipelines/outcomes-form';
import { FreshForm } from '../../../../../components/settings-work/fresh-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { SharedNote } from '../../../../../components/settings-work/shared-note';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { canChooseAllCompanies, screenAccess, screenTitle } from '../../../../../screens/access';
import { callResultsPlace } from '../../../../../screens/call-results';
import { firstFailure } from '../../../../../screens/result';
import { inSentence } from '../../../../../screens/settings-words';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-call-results'),
    (await getTranslations('pipelineSettings'))('changeOutcomes'),
  );
}

/**
 * Settings › Call results and scores › the list of one company and business line, or the shared
 * one, changed and saved as a whole.
 */
export default async function CallResultsEditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-call-results'));
  const { entityId, segment, companyName, href } = callResultsPlace(screen, await searchParams);
  const t = await getTranslations('pipelineSettings');
  const lines = await getTranslations('activity.values.segment');
  const back = href('/settings/call-results');
  const read = await listDispositions({ entityId, segment });
  if (!read.ok || (entityId === null && !read.data.coversAll)) {
    return (
      <Page title={t('outcomes')} back={{ href: back, label: t('resultsTitle') }} width="form">
        {read.ok ? (
          <SharedNote canChooseAll={canChooseAllCompanies(screen)} />
        ) : (
          <ReadFailed failure={firstFailure(read)} />
        )}
      </Page>
    );
  }
  const values = {
    company: companyName ?? '',
    line: segment === null ? '' : inSentence(lines(segment)),
  };
  return (
    <FreshForm>
      <DrawnFor>
        <OutcomesForm
          key={back}
          scope={{ entityId, segment }}
          whose={t(
            `whose.${entityId === null ? 'all' : 'company'}.${segment === null ? 'all' : 'line'}`,
            values,
          )}
          initial={read.data.dispositions}
          back={back}
        />
      </DrawnFor>
    </FreshForm>
  );
}
