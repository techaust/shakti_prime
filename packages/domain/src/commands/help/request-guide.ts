import {
  DomainError,
  guideFor,
  guideVersion,
  GuideRequestedDto,
  newId,
  RequestGuideInput,
} from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `help.guide.request` (HP1, docs/03-roadmap-appendix/phase7.md §4, BLUEPRINT §15): the caller asks
 * for the one-page guide of their own role. The command emits `print.document.requested` for a
 * `role_guide` whose version names the guide; the render worker prints it from the guide's
 * Markdown with the same template path and Chromium as every document (ADR 0009) and records it
 * as a `role_guide` file whose id is the document's id, which the help panel waits for and then
 * opens. A role with no guide (HR Admin) is refused. Nothing else is stored.
 */
export const requestGuide = defineCommand({
  name: 'help.guide.request',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: RequestGuideInput,
  output: GuideRequestedDto,
  auditFields: ['documentType'],
  handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const guide = guideFor(ctx.principal.roleKey);
    if (guide === undefined) throw new DomainError('not_found', 'no guide for this role');
    const fileId = newId();
    const documentType = 'role_guide';
    ctx.emit({
      type: 'print.document.requested',
      entityId: input.entityId,
      aggregateType: 'role_guide',
      aggregateId: fileId,
      payload: { documentType, documentId: fileId, version: guideVersion(guide) },
    });
    ctx.audit({
      aggregateType: 'role_guide',
      aggregateId: fileId,
      entityId: input.entityId,
      before: null,
      after: { documentType },
    });
    return Promise.resolve({ fileId, guide });
  },
});
