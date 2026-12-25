import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listProjectTemplates } from '../../../../../actions/projects';
import { StepsForm } from '../../../../../components/projects/steps-form';
import { FreshForm } from '../../../../../components/settings-work/fresh-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { DEFAULT_PROJECT_STEPS, PROJECT_SEGMENTS } from '../../../../../screens/contract-values';
import { firstFailure } from '../../../../../screens/result';
import { oneParam, settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';
import { inSentence } from '../../../../../screens/settings-words';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-project-steps'),
    (await getTranslations('projectSteps'))('edit'),
  );
}

/** Settings › Project steps › one business line's steps, named and put in order. */
export default async function ProjectStepsEditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-project-steps'));
  const search = await searchParams;
  const { entityId, name: company } = settingCompany(screen, search.company);
  const segment = PROJECT_SEGMENTS.find((s) => s === oneParam(search.line));
  if (segment === undefined) notFound();
  const t = await getTranslations('projectSteps');
  const projects = await getTranslations('projects');
  const back = settingHref('/settings/project-steps', { company: entityId });
  const title = t('editTitle', { segment: inSentence(projects(`segments.${segment}`)) });
  const templates = await listProjectTemplates({ entityId });
  if (!templates.ok) {
    return (
      <Page title={title} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(templates)} />
      </Page>
    );
  }
  const standard = DEFAULT_PROJECT_STEPS.map((key) => ({
    key,
    name: projects(`defaultSteps.${key}`),
  }));
  const current = templates.data.segments.find((s) => s.segment === segment)?.current ?? null;
  return (
    <FreshForm>
      <DrawnFor>
        <StepsForm
          key={`${String(entityId)}-${segment}`}
          entityId={entityId}
          company={company}
          segment={segment}
          title={title}
          steps={
            current?.steps ?? standard.map(({ key, name }) => ({ key, title: name, requires: [] }))
          }
          standard={standard}
          version={current?.version ?? 0}
          back={back}
        />
      </DrawnFor>
    </FreshForm>
  );
}
