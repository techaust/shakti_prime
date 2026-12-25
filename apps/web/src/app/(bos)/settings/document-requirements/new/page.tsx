import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listDocumentRequirements } from '../../../../../actions/documents';
import { PaperForm } from '../../../../../components/documents/paper-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { DOCUMENT_FLOWS, DOCUMENT_STEP_KEYS } from '../../../../../screens/document-values';
import { isStepOf } from '../../../../../screens/papers';
import { firstFailure } from '../../../../../screens/result';
import { oneParam, settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-document-requirements'),
    (await getTranslations('documents.settings'))('addRequirement'),
  );
}

/** Settings › Papers to collect › another paper a step waits for. */
export default async function NewPaperPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-document-requirements'));
  const search = await searchParams;
  const { entityId, name: company } = settingCompany(screen, search.company);
  const flow = DOCUMENT_FLOWS.find((f) => f === oneParam(search.flow)) ?? DOCUMENT_FLOWS[0];
  const t = await getTranslations('documents.settings');
  const back = settingHref('/settings/document-requirements', { company: entityId, flow });
  const papers = await listDocumentRequirements({ entityId });
  if (!papers.ok) {
    return (
      <Page title={t('addRequirement')} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(papers)} />
      </Page>
    );
  }
  const asked = oneParam(search.step);
  return (
    <DrawnFor>
      <PaperForm
        key={`${String(entityId)}-${flow}`}
        entityId={entityId}
        company={company}
        flow={flow}
        papers={papers.data}
        paper={undefined}
        firstStep={isStepOf(flow, asked) ? asked : DOCUMENT_STEP_KEYS[flow][0]}
        back={back}
      />
    </DrawnFor>
  );
}
