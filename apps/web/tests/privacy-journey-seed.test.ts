import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  testPhone,
  testTag,
  whatsappChannel,
} from '@shakti/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { addChat, addNumberChat } from '../e2e/setup/privacy';

/**
 * The privacy journeys' chats on a company with a WhatsApp number it no longer uses beside the one
 * it does: each is made once, on the number in use.
 */

afterAll(closeDb);

/** A customer of company 1 with one person and a number. */
async function someone(by: Principal) {
  const who = { account: newId(), person: `Seed person ${testTag(8)}`, phone: `+91${testPhone()}` };
  const contact = newId();
  await asMigrator(async (m) => {
    await m`insert into accounts (id, type, name, created_by) values (${who.account}, 'farm', ${`Seed farm ${testTag(8)}`}, ${by.id})`;
    await m`insert into account_entities (id, account_id, entity_id, created_by) values (${newId()}, ${who.account}, 1, ${by.id})`;
    await m`insert into contacts (id, name, created_by) values (${contact}, ${who.person}, ${by.id})`;
    await m`insert into account_contacts (account_id, contact_id, role, created_by) values (${who.account}, ${contact}, 'owner', ${by.id})`;
    await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by) values (${newId()}, ${contact}, ${who.phone}, true, ${by.id})`;
  });
  return who;
}

describe('the chats of the privacy journeys', () => {
  it('are made once each, on the number in use, beside one that is not', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const { channelId } = await whatsappChannel(1);
    const former = newId();
    const [asker, sharing] = [await someone(exec), await someone(exec)];
    await asMigrator(async (m) => {
      await m`insert into entity_channels (id, entity_id, channel, number_e164, provider_ref, is_active, created_by)
        values (${former}, 1, 'whatsapp', ${`+91${testPhone()}`}, ${`former${testTag(12)}`}, false, ${exec.id})`;
      await addChat(m, asker, exec.id);
      await addNumberChat(m, sharing.phone, `Seed other ${testTag(8)}`, exec.id);
      const chats = await m<{ wa_id: string; channel_id: string }[]>`
        select wa_id, channel_id from whatsapp_threads
         where wa_id = any (${[asker.phone.slice(1), sharing.phone.slice(1)]})`;
      expect(chats).toHaveLength(2);
      for (const chat of chats) expect(chat.channel_id).toBe(channelId);
    });
  });
});
