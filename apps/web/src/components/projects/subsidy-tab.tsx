import { hasGrant, type Principal, type ProjectDto } from '@shakti/contracts';
import { getSubsidyFlow } from '../../actions/subsidy';
import { customerHref } from '../../screens/customers';
import { firstFailure } from '../../screens/result';
import { FailureMessage } from '../screens/failure';
import { SubsidyPanel } from './subsidy-panel';

/**
 * The project page's Subsidy tab for a PM Surya Ghar project (J4, docs/03-roadmap-appendix/
 * phase4.md §7.1): reads the flow and passes the caller's rights, as the server knows them, to the
 * panel. The row security and the commands decide again on every move.
 */
export async function SubsidyTab({
  project,
  principal,
}: {
  project: ProjectDto;
  principal: Principal;
}) {
  const result = await getSubsidyFlow({ entityId: project.entityId, projectId: project.id });
  if (!result.ok) return <FailureMessage failure={firstFailure(result)} />;
  const can = (key: Parameters<typeof hasGrant>[1], scope: Parameters<typeof hasGrant>[2]) =>
    hasGrant(principal.permissions, key, scope);
  const onIt = project.ownerId === principal.id || project.assigneeIds.includes(principal.id);
  const manage = can('projects.write', 'entity');
  return (
    <SubsidyPanel
      project={{
        entityId: project.entityId,
        id: project.id,
        projectNo: project.projectNo,
        documentsHref: can('crm.account.read', 'entity')
          ? customerHref(project.accountId, project.entityId)
          : null,
      }}
      view={result.data}
      rights={{
        write: manage || (can('projects.write', 'own') && onIt),
        manage,
        decide: can('projects.gate.approve', 'entity'),
        signQc: can('projects.qc.signoff', 'entity'),
      }}
      me={principal.id}
    />
  );
}
