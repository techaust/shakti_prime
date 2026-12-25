import { SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal, principalFor, testTag } from '@shakti/db/testing';
import { addNote } from '../../src/commands/crm/customer';
import { privacyExportRecords } from '../../src/commands/privacy/export';
import { exportPrivacyRequest } from '../../src/commands/privacy/requests';
import { erasureExecutive, inHand, itemsOf, run } from './erasure-support';
import { arrives, forKnown, known, nameOf, number } from './lead-person-support';

/**
 * What the suites of somebody else's words on a person's enquiry build and read back
 * (`asked-by-another.test.ts`, `whose-words.test.ts`; docs/runs/phase7/fu-lead-asker.md). Every
 * name, number and word is made up and found nowhere else.
 */

let exec: Principal;
export async function askedExecutive(): Promise<Principal> {
  exec = await erasureExecutive();
  return exec;
}

const workers: Principal = {
  ...principalFor('system:workers', [1]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
};

export const contact = (id: string | undefined) => ({ kind: 'contact', id: id ?? '' });

/** An access case of the person in hand, with the copy as the worker makes it. */
export async function caseOf(person: string | undefined) {
  const requestId = await inHand('access', contact(person));
  const { fileId } = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
    entityId: 1,
    requestId,
  });
  const copy =
    (await asPrincipal(workers, ({ tx }) => privacyExportRecords({ tx }, 1, requestId, fileId))) ??
    {};
  return { requestId, copy };
}
export async function copyOf(person: string | undefined) {
  return (await caseOf(person)).copy;
}

/** The words a request asks about, by kind. */
export const asked = async (requestId: string) =>
  (await itemsOf(requestId)).map((i) => `${i.kind}: ${i.text ?? ''}`).sort();

export async function leadState(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ erased: boolean; person: string | null }[]>`
      select anonymised_at is not null as erased, contact_id as person from opportunities where id = ${id}`,
  );
  return row;
}

/** What somebody's form brings, each value found nowhere else. */
export function brought() {
  const mark = testTag(10);
  const digits =
    String(Date.now()).slice(-5) + String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  return {
    message: `Subsidy papers for my own roof ${mark}`,
    qualification: { discomConsumerNo: digits, monthlyBillRupees: 7431 },
  };
}

/** A note of the staff's on a lead, found nowhere else. */
export async function noted(account: string, lead: string, words: string): Promise<string> {
  const body = `${words} ${testTag(10)}`;
  await run(exec, addNote, { entityId: 1, accountId: account, opportunityId: lead, body });
  return body;
}

/** A father alone on his customer, with an open lead, and his son's form from the father's phone. */
export async function fatherAndSon() {
  const [father, son, phone] = [nameOf('Gopal'), nameOf('Vikas'), number()];
  const k = await known([{ name: father, phone }]);
  const person = k.people[0] ?? '';
  const lead = (await forKnown(k.account)).id;
  const own = await noted(k.account, lead, 'Pump for the lower well');
  const sons = brought();
  const again = await arrives('website', { name: son, phone }, sons);
  if (again.leadId !== lead || again.outcome !== 'attached') throw new Error('not on his lead');
  const values = [son, sons.message, sons.qualification.discomConsumerNo];
  return { ...k, person, father, son, phone, lead, own, sons, values };
}
