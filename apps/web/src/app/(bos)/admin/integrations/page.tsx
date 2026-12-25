import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { integrationHealth } from '../../../../actions/integrations';
import { CheckAgain, ConnectionsMore } from '../../../../components/integrations/connection-acts';
import { ConnectionsOverview } from '../../../../components/integrations/connections-overview';
import { FailedRead } from '../../../../components/integrations/failed-read';
import { storedFilesStop } from '../../../../actions/files';
import { StoredFilesStop } from '../../../../components/files/stored-files-stop';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import {
  connectionsVerdict,
  type ConnectionState,
  type ConnectionsVerdict,
} from '../../../../observability/connections';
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
 * other buttons, stand on See the details. Above them, while it
 * stands, why stored files with no record are not deleted, with an Executive's word to go on.
 */
export default async function IntegrationsPage() {
  const { access } = await screenAccess(navRequires('admin-integrations'));
  const t = await getTranslations('systems.connections');
  const [read, stored] = await Promise.all([integrationHealth({ limit: 50 }), storedFilesStop()]);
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
      {stored.ok ? null : (
        <FailedRead failure={firstFailure(stored)} title={t('storedFilesNotRead')} />
      )}
      {stored.ok && stored.data.stop !== null ? <StoredFilesStop stop={stored.data.stop} /> : null}
      <ConnectionsOverview verdict={verdict} health={health} companies={companyNames(access)} />
    </Page>
  );
}

/**
 * The answer to the page's own name: Yes only when every connection that is set up works or is
 * rightly quiet, with a word on what was lost meanwhile; otherwise it names those that need a person
 * and those nobody can tell of.
 */
async function Answer({ verdict }: { verdict: ConnectionsVerdict }) {
  const t = await getTranslations('systems.connections');
  const format = await getFormatter();
  const { answer, named, total, checkedAt } = verdict;
  const said = (state: ConnectionState) => ({
    count: named[state].length,
    names: format.list(
      named[state].map((c) => t(`names.${c}`)),
      { type: 'conjunction' },
    ),
  });
  // It works again, and what was turned away meanwhile is still not here.
  const missed = verdict.lost ? [t('answer.lost')] : [];
  const words = () => {
    if (checkedAt === null) return [t('answer.notRead')];
    if (answer === 'none') return [t('answer.none')];
    if (answer === 'yes') {
      return named.quiet.length === 0
        ? [t('answer.yes', { total }), ...missed]
        : [t('answer.yesQuiet', { ...said('quiet'), works: named.works.length, total }), ...missed];
    }
    return [
      ...(named.needs_person.length > 0 ? [t('answer.no', said('needs_person'))] : []),
      ...(named.cannot_tell.length > 0 ? [t('answer.unknown', said('cannot_tell'))] : []),
    ];
  };
  return (
    <span role="status">
      {words().join(' ')}
      {checkedAt === null ? null : (
        <span data-dynamic> {t.rich('answer.checked', momentValues(checkedAt))}</span>
      )}
    </span>
  );
}
