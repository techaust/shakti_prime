import { Button, EmptyState } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { loadDocumentSettings } from '../../../../actions/document-collection';
import { listDocumentRequirements } from '../../../../actions/documents';
import { PapersOfFlow } from '../../../../components/documents/papers-view';
import { TrialSetting } from '../../../../components/documents/trial-setting';
import { FailureMessage } from '../../../../components/screens/failure';
import { ChoiceChips } from '../../../../components/settings-work/choice-chips';
import { PageLink } from '../../../../components/settings-work/page-link';
import { ReadFailed } from '../../../../components/settings-work/read-failed';
import { SettingTabs } from '../../../../components/settings-work/setting-tabs';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { DOCUMENT_FLOWS } from '../../../../screens/document-values';
import { firstFailure } from '../../../../screens/result';
import { oneParam, settingHref } from '../../../../screens/setting-address';
import { settingCompany } from '../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-document-requirements'),
    (await getTranslations('documents.settings'))('title'),
  );
}

const PATH = '/settings/document-requirements';

/**
 * Settings › Papers to collect (an Executive, `documents.requirement.set`,
 * docs/03-roadmap-appendix/phase4.md §6.3): for one company and kind of installation, the papers
 * each step waits for, and whether a person looks at every paper sent on WhatsApp (J7).
 */
export default async function DocumentRequirementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-document-requirements'));
  const search = await searchParams;
  const { entityId, companies } = settingCompany(screen, search.company);
  const flow = DOCUMENT_FLOWS.find((f) => f === oneParam(search.flow)) ?? DOCUMENT_FLOWS[0];
  const t = await getTranslations('documents.settings');
  const docs = await getTranslations('documents');
  const shared = await getTranslations('settingsWork');
  const [papers, settings] = await Promise.all([
    listDocumentRequirements({ entityId }),
    loadDocumentSettings({ entityId }),
  ]);
  const shown = papers.ok ? papers.data.filter((p) => p.flow === flow) : [];
  const add = (
    <Button asChild>
      <PageLink href={settingHref(`${PATH}/new`, { company: entityId, flow }) as Route}>
        <AddIcon aria-hidden />
        {t('addRequirement')}
      </PageLink>
    </Button>
  );
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      width="detail"
      primary={shown.length > 0 ? add : null}
      tabs={
        companies.length < 2 ? undefined : (
          <SettingTabs
            label={shared('companies')}
            tabs={companies.map((c) => ({
              href: settingHref(PATH, { company: c.id, flow }),
              label: c.name,
              current: c.id === entityId,
            }))}
          />
        )
      }
    >
      <ChoiceChips
        legend={t('flow')}
        name="flow"
        value={flow}
        choices={DOCUMENT_FLOWS.map((f) => ({
          value: f,
          label: docs(`flow.${f}`),
          href: settingHref(PATH, { company: entityId, flow: f }),
        }))}
      />
      {!papers.ok ? (
        <ReadFailed failure={firstFailure(papers)} />
      ) : (
        <div className="flex flex-col gap-8">
          {shown.length === 0 ? (
            <EmptyState title={t('nonePapers')} message={t('noneInFlow')} action={add} />
          ) : (
            <PapersOfFlow flow={flow} papers={shown} />
          )}
          {settings.ok ? (
            <TrialSetting key={entityId} initial={settings.data} />
          ) : (
            <FailureMessage failure={firstFailure(settings)} />
          )}
        </div>
      )}
    </Page>
  );
}
