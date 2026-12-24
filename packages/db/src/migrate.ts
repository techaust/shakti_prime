// The migrator's command (docs/05-database.md §3, §8): `migrate-database.ts` with the address and the
// passwords of the environment, or of the repository's .env.
import { optionalEnv, requireEnv } from './env';
import { migrateDatabase } from './migrate-database';

export { BACKUP_CONNECTION_LIMIT, backupRoleProblems } from './migrate-database';

export async function runMigrations(
  options: { rotatePasswords?: boolean; verifyOnly?: boolean } = {},
): Promise<void> {
  const url = requireEnv('DATABASE_URL_MIGRATOR');
  if (options.verifyOnly === true) {
    await migrateDatabase({ url, env: process.env, verifyOnly: true });
    return;
  }
  await migrateDatabase({
    url,
    env: process.env,
    rotatePasswords: options.rotatePasswords ?? false,
    passwords: {
      appUser: requireEnv('APP_USER_PASSWORD'),
      authService: requireEnv('AUTH_SERVICE_PASSWORD'),
      outboxPublisher: requireEnv('OUTBOX_PUBLISHER_PASSWORD'),
      appReader: optionalEnv('APP_READER_PASSWORD'),
      webhookReceiver: optionalEnv('WEBHOOK_RECEIVER_PASSWORD'),
    },
  });
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  const verifyOnly = process.argv.includes('--verify');
  await runMigrations({ rotatePasswords: process.argv.includes('--rotate-passwords'), verifyOnly });
  console.log(
    verifyOnly ? 'db: every migration is applied as it is on disk' : 'db: migrations applied',
  );
}
