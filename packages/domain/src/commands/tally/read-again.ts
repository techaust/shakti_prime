import {
  DomainError,
  ReadTallyCompanyAgainDto,
  ReadTallyCompanyAgainInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';
import { readTallyConnector } from './connectors';

// G5 question a (docs/runs/phase5/g5-phase5-exit.md, the lead's (a) of 01-12-2026): Tally restored
// from a backup, where AlterIDs go back. The connector stops reading the company and Integration
// health says Tally's records went back to an earlier copy (`tally_behind_bos`); an Executive then
// reads the company again from the start. Its cursor goes back to 0 under the next reading
// (`tally_cursors.generation`), the connector reads from 0 on its next cycle, a voucher sent in the
// new reading replaces the stored one whatever its AlterID (unchanged ones keep their link, changed
// ones are altered and matched again by TC3), and the next daily snapshot tombstones what the
// restore lost.

/**
 * `tally.company.read_again`: a person with `admin.integrations.write` at `all` (an Executive),
 * never an agent. Audited on the connector with the Tally company, the new reading, where the
 * cursor stood and the reason.
 */
export const readTallyCompanyAgain = defineCommand({
  name: 'tally.company.read_again',
  permission: 'admin.integrations.write',
  minScope: 'all',
  peopleOnly: true,
  input: ReadTallyCompanyAgainInput,
  output: ReadTallyCompanyAgainDto,
  auditFields: ['tallyCompany', 'generation', 'lastAlterId', 'reason'],
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const connector = await readTallyConnector(ctx, input.connectorId);
    const mapped = connector.companies.some(
      (co) => co.entityId === input.entityId && co.tallyCompany === input.tallyCompany,
    );
    if (!mapped) {
      throw new DomainError('not_found', 'the company is not mapped to the connector', {
        reason: 'tally_company_not_mapped',
      });
    }
    const [cursor] = (await ctx.tx.execute(sql`
      select id, generation, previous_alter_id
        from app.tally_company_read_again(${input.entityId}::smallint,
                                          ${input.tallyCompany}::text)`)) as unknown as {
      id: string;
      generation: number;
      previous_alter_id: string | number;
    }[];
    if (cursor === undefined) {
      throw new DomainError('conflict', 'nothing was read from the company yet', {
        reason: 'tally_company_not_read',
      });
    }
    ctx.audit({
      aggregateType: 'tally_connector',
      aggregateId: input.connectorId,
      entityId: input.entityId,
      before: {
        tallyCompany: input.tallyCompany,
        generation: cursor.generation - 1,
        lastAlterId: Number(cursor.previous_alter_id),
      },
      after: {
        tallyCompany: input.tallyCompany,
        generation: cursor.generation,
        lastAlterId: 0,
        reason: input.reason,
      },
    });
    return {
      entityId: input.entityId,
      tallyCompany: input.tallyCompany,
      generation: cursor.generation,
    };
  },
});
