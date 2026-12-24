import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getSubsidyFlow } from '../../../../../../actions/subsidy';
import { DetailsForm } from '../../../../../../components/projects/details-form';
import { FormUnavailable } from '../../../../../../components/projects/form-unavailable';
import {
  openProject,
  projectBack,
  projectTitle,
  type ProjectParams,
} from '../../../../../../screens/open-project';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<ProjectParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('projects.details');
  return projectTitle(params, (name) => t('tab', { name }));
}

/** What the portal and the electricity bill say of a rooftop, changed by whoever writes it. */
export default async function DetailsPage({ params, searchParams }: Props) {
  const opened = await openProject(params, searchParams);
  const t = await getTranslations('projects.details');
  const { ids } = opened;
  if (!opened.project.ok) return <FormUnavailable title={t('title')} failed={opened.project} />;
  const { view, name, rights } = opened.project.data;
  const back = projectBack(opened, name);
  if (!rights.writes) return <FormUnavailable title={t('title')} back={back} why="notYours" />;
  const subsidy = view.project.flow === 'surya_ghar' ? await getSubsidyFlow(ids) : undefined;
  if (subsidy?.ok === false) {
    return <FormUnavailable title={t('title')} back={back} failed={subsidy} />;
  }
  const flow = subsidy?.data.flow;
  if (!flow || flow.stage === 'completed' || flow.stage === 'cancelled') {
    return <FormUnavailable title={t('title')} back={back} why={flow ? 'ended' : 'noApprovals'} />;
  }
  return (
    <DetailsForm
      // Asked for again once somebody else changed them, it starts from the details as they are.
      key={JSON.stringify([
        flow.portalApplicationNo,
        flow.consumerNo,
        flow.discom,
        flow.sanctionedLoadKw,
        flow.loadEnhancementRequired,
        flow.registeredOn,
        flow.feasibilityApprovedOn,
        flow.netMeterInstalledOn,
        flow.inspectedOn,
      ])}
      project={{ entityId: ids.entityId, id: ids.projectId }}
      flow={flow}
      back={back}
    />
  );
}
