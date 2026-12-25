import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listDocumentRequirements } from '../../../../../actions/documents';
import { PaperForm } from '../../../../../components/documents/paper-form';
import { FreshForm } from '../../../../../components/settings-work/fresh-form';
import { ReadFailed } from '../../../../../components/settings-work/read-failed';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { DOCUMENT_FLOWS } from '../../../../../screens/document-values';
import { firstFailure } from '../../../../../screens/result';
import { oneParam, settingHref } from '../../../../../screens/setting-address';
import { settingCompany } from '../../../../../screens/setting-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('settings-document-requirements'),
    (await getTranslations('documents.settings'))('changePaper'),
  );
}

/** Settings › Papers to collect › one paper a step waits for, changed. */
export default async function PaperEditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('settings-document-requirements'));
  const search = await searchParams;
  const { entityId, name: company } = settingCompany(screen, search.company);
  const flow = DOCUMENT_FLOWS.find((f) => f === oneParam(search.flow));
  if (flow === undefined) notFound();
  const t = await getTranslations('documents.settings');
  const back = settingHref('/settings/document-requirements', { company: entityId, flow });
  const papers = await listDocumentRequirements({ entityId });
  if (!papers.ok) {
    return (
      <Page title={t('changePaper')} back={{ href: back, label: t('title') }} width="form">
        <ReadFailed failure={firstFailure(papers)} />
      </Page>
    );
  }
  const paper = papers.data.find(
    (p) =>
      p.flow === flow &&
      p.stepKey === oneParam(search.step) &&
      p.requirementKey === oneParam(search.paper),
  );
  if (paper === undefined) notFound();
  return (
    <FreshForm>
      <DrawnFor>
        <PaperForm
          key={paper.id}
          entityId={entityId}
          company={company}
          flow={flow}
          papers={papers.data}
          paper={paper}
          firstStep={paper.stepKey}
          back={back}
        />
      </DrawnFor>
    </FreshForm>
  );
}
