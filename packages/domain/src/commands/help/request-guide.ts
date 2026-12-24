import {
  DomainError,
  guideFor,
  guideVersion,
  GuideRequestedDto,
  RequestGuideInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { inArray } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { guideFileIds } from '../../help/guide-file';
import { requireEntity } from '../crm/opportunity-shared';
import { isAbandoned } from '../files/stored-bytes';

/**
 * `help.guide.request` (HP1, docs/03-roadmap-appendix/phase7.md §4, BLUEPRINT §15): the caller asks
 * for the one-page guide of their own role, in the edition the app would print now (`edition`, the
 * hash of its words, template, styles and fonts). The edition names the file (`guideFileIds`): one
 * printed before and still kept in the app's store (`bucket`) is handed back, and nothing is asked
 * for; one another store holds (a restored database, a new bucket) could not be opened, so it
 * counts as gone and the guide is printed again under the next id. Otherwise the command
 * emits `print.document.requested` for a `role_guide` whose version names the guide; the render
 * worker prints it from the guide's Markdown with the same template path and Chromium as every
 * document (ADR 0009) and records it as a `role_guide` file whose id is the document's id, which
 * the help panel waits for and then opens. Two people asking at once ask for the same file, which
 * is recorded once, and asking again prints a guide whose first job failed. A role with no guide
 * (HR Admin) is refused.
 */
export const requestGuide = defineCommand({
  name: 'help.guide.request',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: RequestGuideInput,
  output: GuideRequestedDto,
  auditFields: ['documentType'],
  unmaskedFields: [
    // A SHA-256 in hexadecimal, worked out by the server.
    'edition',
  ],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const guide = guideFor(ctx.principal.roleKey);
    if (guide === undefined) throw new DomainError('not_found', 'no guide for this role');
    const f = schema.files;
    const ids = guideFileIds(input.entityId, guide, input.edition);
    const made = await ctx.tx
      .select({
        id: f.id,
        status: f.status,
        bucket: f.bucket,
        deletedAt: f.deletedAt,
        scanResult: f.scanResult,
      })
      .from(f)
      .where(inArray(f.id, ids));
    const ready = made.find((file) => file.status === 'ready' && file.bucket === input.bucket);
    if (ready !== undefined) return { fileId: ready.id, guide };

    // One still to be printed, or whose print was given up (its row comes before its page), is asked
    // for again under its own id. Every other file made is one a later edition replaced, whose bytes
    // are deleted, or one of another store: the next id.
    const waits = (file: (typeof made)[number]) =>
      file.bucket === input.bucket &&
      ((file.status === 'pending' && file.deletedAt === null) || isAbandoned(file));
    const used = new Set(made.filter((file) => !waits(file)).map((file) => file.id));
    const fileId = ids.find((id) => !used.has(id));
    if (fileId === undefined) {
      throw new DomainError('internal', `edition of the ${guide} guide printed too many times`);
    }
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
    return { fileId, guide };
  },
});
