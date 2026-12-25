import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listChecklists } from '../../../../actions/project-qc';
import { ChecklistsOfLine } from '../../../../components/projects/checklists-view';
import { ChoiceChips } from '../../../../components/settings-work/choice-chips';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { PROJECT_SEGMENTS } from '../../../../screens/contract-values';
import { firstFailure } from '../../../../screens/result';
import { oneParam, settingHref } from '../../../../screens/setting-address';
import { settingCompany } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-checklists'),
    (await getTranslations('checklists'))('title'),
  );
}

const PATH = '/settings/checklists';

/**
 * Settings › Checklists (docs/03-roadmap-appendix/phase4.md §7.3, `projects.write` for every
 * company): for one company and business line, what is asked at each step. A step opens its own
 * checklist.
 */
export default async function ChecklistsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-checklists'));
  const search = await searchParams;
  const { entityId, companies } = settingCompany(screen, search.company);
  const segment = PROJECT_SEGMENTS.find((s) => s === oneParam(search.line)) ?? PROJECT_SEGMENTS[0];
  const t = await getTranslations('checklists');
  const projects = await getTranslations('projects');
  const shared = await getTranslations('settingsWork');
  const checklists = await listChecklists({ entityId });
  const line = checklists.ok
    ? checklists.data.segments.find((s) => s.segment === segment)
    : undefined;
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
              href: settingHref(PATH, { company: c.id, line: segment }),
              label: c.name,
              current: c.id === entityId,
            }))}
          />
        )
      }
    >
      <ChoiceChips
        legend={shared('line')}
        name="line"
        value={segment}
        choices={PROJECT_SEGMENTS.map((s) => ({
          value: s,
          label: projects(`segments.${s}`),
          href: settingHref(PATH, { company: entityId, line: s }),
        }))}
      />
      {line === undefined ? (
        <ReadFailed failure={firstFailure(checklists)} />
      ) : (
        <ChecklistsOfLine entityId={entityId} line={line} />
      )}
    </Page>
  );
}
