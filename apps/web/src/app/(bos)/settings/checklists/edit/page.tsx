import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listChecklists } from '../../../../../actions/project-qc';
import { ChecklistForm } from '../../../../../components/projects/checklist-form';
import { FreshForm } from '../../../../../components/settings-work/fresh-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { DEFAULT_PROJECT_STEPS, PROJECT_SEGMENTS } from '../../../../../screens/contract-values';
import { isOneOf } from '../../../../../screens/customers';
import { firstFailure } from '../../../../../screens/result';
import { oneParam, settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';
import { inSentence } from '../../../../../screens/settings-words';
import { wordsOf } from '../../../../../screens/words';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-checklists'),
    (await getTranslations('checklists'))('edit'),
  );
}

/** Settings › Checklists › what is asked at one step of a business line. */
export default async function ChecklistEditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-checklists'));
  const search = await searchParams;
  const { entityId, name: company } = settingCompany(screen, search.company);
  const segment = PROJECT_SEGMENTS.find((s) => s === oneParam(search.line));
  if (segment === undefined) notFound();
  const t = await getTranslations('checklists');
  const projects = await getTranslations('projects');
  const back = settingHref('/settings/checklists', { company: entityId, line: segment });
  const checklists = await listChecklists({ entityId });
  if (!checklists.ok) {
    return (
      <Page title={t('edit')} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(checklists)} />
      </Page>
    );
  }
  const stepKey = oneParam(search.step);
  const step = checklists.data.segments
    .find((s) => s.segment === segment)
    ?.steps.find((s) => s.key === stepKey);
  if (step === undefined) notFound();
  const name =
    step.title ??
    (isOneOf(DEFAULT_PROJECT_STEPS, step.key)
      ? projects(`defaultSteps.${step.key}`)
      : wordsOf(step.key));
  return (
    <FreshForm>
      <DrawnFor>
        <ChecklistForm
          key={`${String(entityId)}-${segment}-${step.key}`}
          entityId={entityId}
          company={company}
          segment={segment}
          stepKey={step.key}
          step={name}
          title={t('editTitle', {
            step: name,
            segment: inSentence(projects(`segments.${segment}`)),
          })}
          items={step.current?.items ?? []}
          version={step.versions}
          back={back}
        />
      </DrawnFor>
    </FreshForm>
  );
}
