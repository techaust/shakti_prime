import { AttachProformaPdfInput, DomainError, ProformaPdfDto } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `finance.proforma.pdf.attach` (ADR 0009, docs/03-roadmap-appendix/phase5.md §6.1): the render
 * worker attaches the PDF it printed and recorded (`files.document.record`) to its proforma. Only
 * the worker principal holds `files.process`, and it reaches the proforma only through
 * `app.attach_proforma_pdf()`, which takes a ready `proforma_pdf` file of the proforma's company:
 * the proforma as issued while it is live and has no PDF, and the one marked cancelled once it is
 * cancelled, in place of the first. A delivery that runs again attaches nothing new. One as issued
 * that comes after the cancel is left out and is no failure, since the queue would only bring it
 * again: `attached` is then false.
 */
export const attachProformaPdf = defineCommand({
  name: 'finance.proforma.pdf.attach',
  permission: 'files.process',
  minScope: 'entity',
  input: AttachProformaPdfInput,
  output: ProformaPdfDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select app.attach_proforma_pdf(${input.entityId}::smallint, ${input.proformaId}::uuid, ${input.fileId}::uuid,
                                          ${input.version}::int) as outcome`,
    )) as unknown as { outcome: 'attached' | 'superseded' | 'refused' }[];
    const outcome = rows[0]?.outcome;
    if (outcome === 'superseded') {
      return { proformaId: input.proformaId, pdfFileId: input.fileId, attached: false };
    }
    if (outcome !== 'attached') {
      throw new DomainError(
        'conflict',
        `proforma ${input.proformaId} takes no PDF ${input.fileId}`,
        { reason: 'proforma_pdf_mismatch' },
      );
    }
    ctx.audit({
      aggregateType: 'proforma',
      aggregateId: input.proformaId,
      entityId: input.entityId,
      after: { pdfFileId: input.fileId },
    });
    return { proformaId: input.proformaId, pdfFileId: input.fileId, attached: true };
  },
});
