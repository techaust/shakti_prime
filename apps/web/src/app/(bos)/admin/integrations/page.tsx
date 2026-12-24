import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { integrationHealth } from '../../../../actions/integrations';
import { CheckAgain, ConnectionsMore } from '../../../../components/integrations/connection-acts';
import { ConnectionsOverview } from '../../../../components/integrations/connections-overview';
import { FailedRead } from '../../../../components/integrations/failed-read';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { connectionsVerdict, type ConnectionsVerdict } from '../../../../observability/connections';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { momentValues } from '../../../../components/date-time';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('admin-integrations'),
    (await getTranslations('systems.connections'))('title'),
  );
}

/**
 * Settings › Is everything working? (docs/runs/phase7/vs-settings-systems.md point 1): the answer
 * in the first line, what to do about it, and every connection. What the repairs need, and today's
 * other buttons, stand on See the details.
 */
export default async function IntegrationsPage() {
  const { access } = await screenAccess(navRequires('admin-integrations'));
  const t = await getTranslations('systems.connections');
  const read = await integrationHealth({ limit: 50 });
  const health = read.ok ? read.data : null;
  const verdict = connectionsVerdict(health);
  return (
    <Page
      title={t('title')}
      description={<Answer verdict={verdict} />}
      secondary={<CheckAgain />}
      more={<ConnectionsMore />}
    >
      {read.ok ? null : <FailedRead failure={firstFailure(read)} title={t('nothingRead')} />}
      <ConnectionsOverview verdict={verdict} health={health} companies={companyNames(access)} />
    </Page>
  );
}

/** The answer to the page's own name. A part that could not be read is never a Yes. */
async function Answer({ verdict }: { verdict: ConnectionsVerdict }) {
  const t = await getTranslations('systems.connections.answer');
  const { answer, needPerson, unread, total, checkedAt } = verdict;
  return (
    <span role="status">
      {answer === 'yes' ? t('yes') : null}
      {answer === 'no' ? t('no', { count: needPerson, total }) : null}
      {unread === 0 ? null : (
        <>
          {answer === 'no' ? ' ' : null}
          {t('unread', { count: unread })}
        </>
      )}
      {checkedAt === null ? null : (
        <span data-dynamic> {t.rich('checked', momentValues(checkedAt))}</span>
      )}
    </span>
  );
}
