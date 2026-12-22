import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import {
  newBackupPassword,
  poolerAddress,
  scramVerifier,
  setBackupVerifier,
} from '../../src/backup-login';
import { requireEnv } from '../../src/env';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  principalFor,
  whatsappChannel,
  whatsappCustomer,
} from '../../src/testing/index';

// The backup login's password (docs/runbooks/deploy.md §1 step 4): the owner's script gives the
// database only its SCRAM verifier, and the login then signs in with the password alone.

afterAll(closeDb);

/** The local database's address, signed in as app_backup with this password. */
function asBackup(password: string): string {
  const url = new URL(requireEnv('DATABASE_URL_MIGRATOR'));
  url.username = 'app_backup';
  url.password = encodeURIComponent(password);
  return url.toString();
}

describe("the backup login's password", () => {
  it('is kept as a verifier that signs in with the password and with nothing else', async () => {
    const password = newBackupPassword();
    expect(password).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const verifier = scramVerifier(password);
    expect(verifier).toMatch(
      /^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/,
    );
    expect(verifier).not.toContain(password);
    try {
      await asMigrator((m) => setBackupVerifier(m, verifier));
      const backup = postgres(asBackup(password), { max: 1, connect_timeout: 10 });
      try {
        const [row] = await backup<{ who: string; readOnly: string }[]>`
          select current_user as who, current_setting('transaction_read_only') as "readOnly"`;
        expect(row).toEqual({ who: 'app_backup', readOnly: 'on' });
      } finally {
        await backup.end();
      }
      const wrong = postgres(asBackup(newBackupPassword()), { max: 1, connect_timeout: 10 });
      try {
        await expect(wrong`select 1`).rejects.toThrow(/password authentication failed/);
      } finally {
        await wrong.end();
      }
    } finally {
      // Locally the login keeps no password, as the migrations make it.
      await asMigrator((m) => m`alter role app_backup with password null`);
    }
  });

  it('refuses a plain password, which would reach the server and its log', async () => {
    await expect(asMigrator((m) => setBackupVerifier(m, newBackupPassword()))).rejects.toThrow(
      'not a SCRAM-SHA-256 verifier',
    );
    await expect(
      asMigrator((m) => setBackupVerifier(m, "SCRAM-SHA-256$4096:a$b:c'; drop table x; --")),
    ).rejects.toThrow('not a SCRAM-SHA-256 verifier');
    expect(() => scramVerifier('pass word')).toThrow('printable ASCII');
  });

  it("builds only the named project's Mumbai session pooler address", () => {
    // The project is the caller's (the owner names production's); no file names it.
    const ref = 'abcdefghijklmnopqrst';
    expect(
      poolerAddress('app_backup', 'aws-1-ap-south-1.pooler.supabase.com', 'a/b:c@d', ref),
    ).toBe(
      `postgresql://app_backup.${ref}:a%2Fb%3Ac%40d@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`,
    );
    for (const host of [
      `db.${ref}.supabase.co`,
      'aws-1-us-east-1.pooler.supabase.com',
      'aws-1-ap-south-1.pooler.supabase.com.example.in',
    ]) {
      expect(() => poolerAddress('app_backup', host, 'value', ref)).toThrow(
        'session pooler in Mumbai',
      );
    }
    for (const other of ['', 'abc', 'ABCDEFGHIJKLMNOPQRST', `${ref}x`, 'abcdefghij@lmnopqrst']) {
      expect(() =>
        poolerAddress('app_backup', 'aws-1-ap-south-1.pooler.supabase.com', 'value', other),
      ).toThrow('not a Supabase project ref');
    }
  });
});

describe('what the backup login reads (docs/05-database.md §10)', () => {
  it("reads a WhatsApp message in its partition, and the message's key, as pg_dump copies them", async () => {
    // pg_dump copies each partition's rows from the partition itself, so app_backup must read the
    // partitions' schema, not only the parent: without it a copy held the keys and no messages,
    // and could not be restored.
    const channel = await whatsappChannel(1);
    const customer = await whatsappCustomer(1);
    const workers: Principal = {
      ...principalFor('system:workers', [1]),
      id: SYSTEM_WORKERS_PRINCIPAL_ID,
      kind: 'system',
    };
    const wamid = `wamid.${newId()}`;
    const [recorded] = await asPrincipal(
      workers,
      async ({ tx }) =>
        (await tx.execute(sql`
          select message_id from app.whatsapp_record_inbound(
            ${channel.phoneNumberId}, ${customer.waId}, ${wamid}, 'text',
            'When can you come to the farm', null, now(), 'people')`)) as unknown as {
          message_id: string;
        }[],
    );
    const messageId = recorded?.message_id ?? '';
    const [stored] = await asMigrator(
      (m) => m<{ partition: string }[]>`
        select tableoid::regclass::text as partition from whatsapp_messages where id = ${messageId}`,
    );
    const partition = stored?.partition ?? '';
    expect(partition).toMatch(/^messaging_partitions\.whatsapp_messages_\d{4}_\d{2}$/);

    const password = newBackupPassword();
    try {
      await asMigrator((m) => setBackupVerifier(m, scramVerifier(password)));
      const backup = postgres(asBackup(password), { max: 1, connect_timeout: 10 });
      try {
        const message = await backup<{ id: string; body: string }[]>`
          select id, body_masked as body from ${backup(partition)} where id = ${messageId}`;
        const key = await backup<{ messageId: string }[]>`
          select message_id as "messageId" from whatsapp_message_keys
           where provider_message_id = ${wamid}`;
        // The default partition, which holds a message of a month with no partition of its own.
        const fallback = await backup<{ n: number }[]>`
          select count(*)::int as n from messaging_partitions.whatsapp_messages_default`;
        expect({ message: [...message], key: [...key], fallback: fallback.length }).toEqual({
          message: [{ id: messageId, body: 'When can you come to the farm' }],
          key: [{ messageId }],
          fallback: 1,
        });
      } finally {
        await backup.end();
      }
    } finally {
      await asMigrator((m) => m`alter role app_backup with password null`);
    }
  });
});
