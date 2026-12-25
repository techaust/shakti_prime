import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { getSubsidyFlow } from '../../../../../../actions/subsidy';
import { AnswerForm } from '../../../../../../components/projects/answer-form';
import { FormUnavailable } from '../../../../../../components/projects/form-unavailable';
import { istToday } from '../../../../../../screens/ist';
import {
  openProject,
  projectBack,
  projectTitle,
  type ProjectParams,
} from '../../../../../../screens/open-project';
import { gateHere, gateSent } from '../../../../../../screens/project-gate';
import { projectHref } from '../../../../../../screens/projects';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<ProjectParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('projects.answer');
  return projectTitle(params, (name) => t('tab', { name }));
}

/** Record what the subsidy portal or the electricity company answered, for whoever may decide. */
export default async function AnswerPage({ params, searchParams }: Props) {
  const opened = await openProject(params, searchParams);
  const t = await getTranslations('projects.answer');
  const { ids, principal, from } = opened;
  if (!opened.project.ok) return <FormUnavailable title={t('title')} failed={opened.project} />;
  const { view, name, rights } = opened.project.data;
  const back = projectBack(opened, name);
  if (!rights.decides) return <FormUnavailable title={t('title')} back={back} why="notYours" />;
  const subsidy = view.project.flow === 'surya_ghar' ? await getSubsidyFlow(ids) : undefined;
  if (subsidy?.ok === false) {
    return <FormUnavailable title={t('title')} back={back} failed={subsidy} />;
  }
  const gate = gateHere(subsidy?.data.flow ?? null);
  if (subsidy === undefined || gate?.state !== 'submitted') {
    return <FormUnavailable title={t('title')} back={back} why="noAnswer" />;
  }
  const docs = await getTranslations('documents.requirement');
  return (
    <DrawnFor>
      <AnswerForm
        project={{ entityId: ids.entityId, id: ids.projectId }}
        gate={{ id: gate.id, gate: gate.gate, submittedAt: gate.submittedAt }}
        own={gate.submittedBy === principal.id}
        load={subsidy.data.flow?.sanctionedLoadKw ?? null}
        papers={{
          missing: gate.missingDocuments.map((key) => docs(key)).join(', '),
          href: projectHref(ids.entityId, ids.projectId, { tab: 'papers', from }),
        }}
        sent={await gateSent(gate, subsidy.data.people)}
        today={istToday(new Date())}
        back={back}
      />
    </DrawnFor>
  );
}
