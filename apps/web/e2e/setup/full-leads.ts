// The leads of the tele-caller whose list fills its first page (`e2e/leads.spec.ts`, WEB-1), written
// by the seed on the host. Made once, through the lead command, with names, numbers and scores that
// all differ, as a caller's do: fifty copies of one lead would pack to almost nothing and weigh less
// than any real page. The scores and their reasons are written straight to the rows, since the
// scoring rules are a setting this company has none of. Every name, number and score is made up.
import { asMigrator, principalFor, testPhone } from '@shakti/db/testing';
import { createLead, executeCommand } from '@shakti/domain';
import { FULL_LEADS } from '../support/users';

const FIRST = ['Bhanwar', 'Kamla', 'Rajendra', 'Sushila', 'Mahendra', 'Geeta', 'Om Prakash'];
const LAST = ['Choudhary', 'Kumawat', 'Rathore', 'Meena', 'Saini', 'Gurjar', 'Shekhawat', 'Jangid'];
const FACTORS = ['source', 'segment', 'district', 'system_size', 'age_days'] as const;

/** A name no other of these leads has. */
const nameOf = (n: number): string =>
  `Weighed ${FIRST[n % FIRST.length] ?? ''} ${LAST[n % LAST.length] ?? ''} ${String(n + 1)}`;

/** Three rules that moved a lead's score, and the score they leave it at. */
function scoreOf(n: number) {
  const reasons = [0, 1, 2].map((k) => {
    const factor = FACTORS[(n + k) % FACTORS.length] ?? 'source';
    return {
      factor,
      points: ((n * 7 + k * 5) % 30) - 10,
      labelKey: `leads.score.reasons.${factor}`,
    };
  });
  const score = 50 + reasons.reduce((sum, r) => sum + r.points, 0);
  return { reasons, score: Math.min(100, Math.max(0, score)) };
}

/** Makes the caller's leads that are not there yet; a later run finds them and makes none. */
export async function ensureFullLeads(ownerId: string): Promise<void> {
  const [held] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from opportunities
       where owner_id = ${ownerId} and entity_id = ${FULL_LEADS.entityId} and archived_at is null`,
  );
  const owner = principalFor('tele_caller_cc', [FULL_LEADS.entityId], { id: ownerId });
  for (let n = held?.n ?? 0; n < FULL_LEADS.count; n += 1) {
    const made = await executeCommand(owner, {}, createLead, {
      entityId: FULL_LEADS.entityId,
      pipelineKey: 'farmer_pumps',
      contact: { name: nameOf(n), phone: testPhone() },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Kishangarh', pin: '305801' },
      sourceCode: 'walk_in',
    });
    const { reasons, score } = scoreOf(n);
    await asMigrator(
      (m) => m`update opportunities
                  set score = ${score}, score_reasons_json = ${m.json(reasons)},
                      score_changed_by = ${ownerId}, score_changed_at = now()
                where id = ${made.id}`,
    );
  }
}
