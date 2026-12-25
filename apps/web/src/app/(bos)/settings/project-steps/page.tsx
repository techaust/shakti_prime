import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listDocumentRequirements } from '../../../../actions/documents';
import { listChecklists } from '../../../../actions/project-qc';
import { listProjectTemplates } from '../../../../actions/projects';
import { StepsOfLine } from '../../../../components/projects/steps-view';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { stepAsks } from '../../../../screens/project-steps';
import { firstFailure } from '../../../../screens/result';
import { settingHref } from '../../../../screens/setting-address';
import { settingCompany } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-project-steps'),
    (await getTranslations('projectSteps'))('title'),
  );
}

const PATH = '/settings/project-steps';

/**
 * Settings › Project steps (docs/03-roadmap-appendix/phase4.md §6.1, question 2 (a),
 * `projects.write` for every company): each business line's steps for one company, each step with
 * what it asks for. They are changed on a page of their own.
 */
export default async function ProjectStepsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-project-steps'));
  const { entityId, companies } = settingCompany(screen, (await searchParams).company);
  const t = await getTranslations('projectSteps');
  const shared = await getTranslations('settingsWork');
  const [templates, checklists, papers] = await Promise.all([
    listProjectTemplates({ entityId }),
    listChecklists({ entityId }),
    listDocumentRequirements({ entityId }),
  ]);
  const asks = checklists.ok && papers.ok ? stepAsks(checklists.data, papers.data) : null;
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      tabs={
        companies.length < 2 ? undefined : (
          <SettingTabs
            label={shared('companies')}
            tabs={companies.map((c) => ({
              href: settingHref(PATH, { company: c.id }),
              label: c.name,
              current: c.id === entityId,
            }))}
          />
        )
      }
    >
      {templates.ok ? (
        <div className="flex flex-col gap-8">
          {asks === null ? <p className="text-text-muted">{t('asksNotShown')}</p> : null}
          {templates.data.segments.map((line) => (
            <StepsOfLine key={line.segment} entityId={entityId} line={line} asks={asks} />
          ))}
        </div>
      ) : (
        <ReadFailed failure={firstFailure(templates)} />
      )}
    </Page>
  );
}
