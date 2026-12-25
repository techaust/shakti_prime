import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { EmptyState } from '@shakti/ui';
import { PapersIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { getSubsidyFlow } from '../../../../../../actions/subsidy';
import { FormUnavailable } from '../../../../../../components/projects/form-unavailable';
import { GatePack } from '../../../../../../components/projects/gate-pack';
import { SendForm } from '../../../../../../components/projects/send-form';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { istToday } from '../../../../../../screens/ist';
import {
  openProject,
  projectBack,
  projectTitle,
  type ProjectParams,
} from '../../../../../../screens/open-project';
import { gateHere, gateSent } from '../../../../../../screens/project-gate';
import { projectFormHref, projectHref } from '../../../../../../screens/projects';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<ProjectParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('projects.send');
  return projectTitle(params, (name) => t('tab', { name }));
}

/**
 * The papers of a rooftop's approvals: sent from here by whoever writes the project, while the
 * stage's approval waits for them; else each approval's pack, to open again.
 */
export default async function SendPage({ params, searchParams }: Props) {
  const opened = await openProject(params, searchParams);
  const t = await getTranslations('projects.send');
  const { ids, from } = opened;
  if (!opened.project.ok) return <FormUnavailable title={t('packs')} failed={opened.project} />;
  const { view, name, rights } = opened.project.data;
  const back = projectBack(opened, name);
  const subsidy = view.project.flow === 'surya_ghar' ? await getSubsidyFlow(ids) : undefined;
  if (subsidy?.ok === false) {
    return <FormUnavailable title={t('packs')} back={back} failed={subsidy} />;
  }
  const flow = subsidy?.data.flow ?? null;
  if (subsidy === undefined || flow === null) {
    return <FormUnavailable title={t('packs')} back={back} why="noApprovals" />;
  }
  const project = { entityId: ids.entityId, id: ids.projectId };
  const connection = [
    flow.discom,
    flow.consumerNo,
    flow.portalApplicationNo,
    flow.sanctionedLoadKw,
  ].join('|');
  const gate = gateHere(flow);
  if (gate && rights.writes && (gate.state === 'pending' || gate.state === 'rejected')) {
    const docs = await getTranslations('documents.requirement');
    const gates = await getTranslations('subsidy.gates');
    const missing = new Set(gate.missingDocuments);
    return (
      <DrawnFor>
        <SendForm
          project={project}
          gate={{
            id: gate.id,
            gate: gate.gate,
            state: gate.state,
            rejectionReason: gate.rejectionReason,
          }}
          papers={{
            list: subsidy.data.requirements
              .filter((need) => need.stepKey === gate.gate)
              .map(({ requirementKey: key }) => ({
                key,
                name: docs(key),
                filed: !missing.has(key),
              })),
            href: projectHref(ids.entityId, ids.projectId, { tab: 'papers', from }),
          }}
          enterLoad={
            gate.gate === 'feasibility' && flow.sanctionedLoadKw === null
              ? projectFormHref(ids.entityId, ids.projectId, 'details', from)
              : undefined
          }
          connection={connection}
          subtitle={t('subtitle', { gate: gates(gate.gate), name })}
          today={istToday(new Date())}
          back={back}
        />
      </DrawnFor>
    );
  }
  const sent = flow.gates.filter((g) => g.state !== 'pending' || g.history.length > 0);
  const gates = await getTranslations('subsidy.gates');
  return (
    <Page title={t('packs')} description={t('packsIntro')} back={back} width="form">
      {sent.length === 0 ? (
        <EmptyState icon={<PapersIcon />} title={t('noneTitle')} message={t('none')} />
      ) : (
        <div className="flex min-w-0 flex-col gap-8">
          {await Promise.all(
            [...sent].reverse().map(async (g) => (
              <Section
                key={g.id}
                title={gates(g.gate)}
                note={<span data-dynamic>{await gateSent(g, subsidy.data.people)}</span>}
              >
                <GatePack
                  project={project}
                  gateId={g.id}
                  canPrepare={rights.writes && g.gate === flow.stage}
                  version={connection}
                />
              </Section>
            )),
          )}
        </div>
      )}
    </Page>
  );
}
