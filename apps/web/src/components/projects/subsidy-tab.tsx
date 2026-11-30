import type { ProjectDto } from '@shakti/contracts';
import type { Route } from 'next';
import { getSubsidyFlow } from '../../actions/subsidy';
import { firstFailure } from '../../screens/result';
import type { SubsidyRights } from '../../screens/subsidy';
import { FailureMessage } from '../screens/failure';
import { SubsidyPanel } from './subsidy-panel';

/**
 * The project page's Subsidy tab for a PM Surya Ghar project (J4, docs/03-roadmap-appendix/
 * phase4.md §7.1): reads the flow on the server and hands it to the panel with the caller's
 * rights, as the page worked them out. The row security and the commands decide again on every
 * move.
 */
export async function SubsidyTab({
  project,
  rights,
  me,
  documentsHref,
}: {
  project: ProjectDto;
  rights: SubsidyRights;
  me: string;
  documentsHref: Route | null;
}) {
  const result = await getSubsidyFlow({ entityId: project.entityId, projectId: project.id });
  if (!result.ok) return <FailureMessage failure={firstFailure(result)} />;
  return (
    <SubsidyPanel
      project={{
        entityId: project.entityId,
        id: project.id,
        projectNo: project.projectNo,
        documentsHref,
      }}
      view={result.data}
      rights={rights}
      me={me}
    />
  );
}
