import { AgeingDto, AgeingInput, newId } from '@shakti/contracts';
import { defineCommand } from '../../command/define-command';
import { readAgeing } from '../../queries/finance/ageing';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * `finance.ageing.export` (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04, RPT-02): a
 * person downloads the company's ageing view as a file. It answers the same rows as the view,
 * read under the caller's own `finance.read` (`readAgeing`), and is a command so that every
 * export is on the audit trail with its filters (the company, whose outstanding, the day) and its
 * row count; the file is made in the browser from the answer. `reports.export` with
 * `finance.read`; people only.
 */
export const exportAgeing = defineCommand({
  name: 'finance.ageing.export',
  permission: 'reports.export',
  minScope: 'team',
  alsoRequires: [{ permission: 'finance.read', minScope: 'own' }],
  peopleOnly: true,
  input: AgeingInput,
  output: AgeingDto,
  auditFields: ['ageingKind', 'asOf', 'rowCount'],
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const ageing = await readAgeing(ctx, input, ctx.now);
    ctx.audit({
      aggregateType: 'ageing_export',
      aggregateId: newId(),
      entityId: input.entityId,
      after: { ageingKind: ageing.kind, asOf: ageing.asOf, rowCount: ageing.rows.length },
    });
    return ageing;
  },
});
