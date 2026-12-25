import { asMigrator } from '@shakti/db/testing';
import { stopSignsOf } from '@shakti/domain';
import { STOPPED_NUMBERS } from '../support/users';

/**
 * The numbers a journey types that stopped WhatsApp messages before the BOS forgot them
 * (leads.spec.ts): on the list by their sign alone, as an erasure leaves them. One a run before this
 * typed in is on record again with its STOP, and needs no sign.
 */
export async function ensureStoppedNumbers(): Promise<void> {
  await asMigrator(async (m) => {
    for (const mobile of Object.values(STOPPED_NUMBERS)) {
      const [first] = stopSignsOf(mobile);
      if (first === undefined) throw new Error('no secret signs here');
      const [keyId, sign] = first;
      await m`insert into whatsapp_stops (key_id, sign, stopped_on)
        select ${keyId}, ${sign}, '2026-11-20'
         where not exists (select 1 from contact_phones where e164 = ${`+91${mobile}`})
        on conflict do nothing`;
    }
  });
}
