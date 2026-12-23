// The Tally checks journeys' seed (`e2e/tally.spec.ts`), written on the host as the table owner:
// per project, a Tally company of company 3 with three sales Tally sent long ago, and a daily check
// held because it no longer names them. Each run puts the records and the check back, so the
// Executive confirms it afresh. None is linked to an order: how many payments a confirmation takes
// back is tested on real Postgres (`packages/domain/tests/commands/reconciliation.test.ts`).
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { TALLY_CHECK_JOURNEY as J } from '../support/tally-checks';
import { PROJECTS } from '../support/users';
import { CONNECTOR_ID } from './reconciliation';

const guidOf = (project: number, record: number): string =>
  `5b2f7c10-6d4e-4a8b-9c1d-2e3f4a5b6c7d-${String(project + 1)}${String(record)}`;

/** After the reconciliation journeys, whose connector these checks name. */
export async function ensureTallyCheckJourneys(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Tombstones are append-only; the journeys' own rows are removed past the triggers.
      await tx`set local session_replication_role = replica`;
      for (const [index, project] of PROJECTS.entries()) {
        const company = J.tallyCompany[project];
        const guids = Array.from({ length: J.records }, (_, n) => guidOf(index, n + 1));
        await tx`delete from tally_voucher_tombstones where voucher_guid in ${tx(guids)}`;
        await tx`delete from tally_snapshots where tally_company = ${company}`;
        await tx`delete from tally_vouchers where guid in ${tx(guids)}`;
        for (const [n, guid] of guids.entries()) {
          await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid,
                     alter_id, type, type_name, voucher_no, voucher_date, party_name, amount,
                     is_cancelled, is_optional, payload_json, state, state_changed_at, received_at,
                     updated_at)
                   values (${newId()}, ${J.entityId}, ${company}, ${CONNECTOR_ID}, ${guid}, ${n + 1},
                           'sales', 'Sales', ${`JRN/CHECK/${String(n + 1)}`}, '2025-04-10',
                           'Journeys check dealer', '1.00', false, false, '{}'::jsonb, 'linked',
                           now(), now() - interval '2 hours', now())`;
        }
        await tx`insert into tally_snapshots (id, entity_id, tally_company, connector_id, as_of,
                   from_date, guid_count, live, tombstoned, missing, reappeared, state, held_guids,
                   compared_at, created_at)
                 values (${newId()}, ${J.entityId}, ${company}, ${CONNECTOR_ID},
                         now() - interval '1 hour', '2025-04-01', 0, ${J.records}, 0, 0, 0, 'held',
                         ${guids}, now(), now())`;
      }
    }),
  );
}
