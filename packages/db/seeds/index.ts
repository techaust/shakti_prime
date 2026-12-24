// The seed's command: `seed-database.ts` with the address of the environment, or of the
// repository's .env.
import { requireEnv } from '../src/env';
import { seedDatabase } from './seed-database';

export async function runSeeds(): Promise<void> {
  await seedDatabase(requireEnv('DATABASE_URL_MIGRATOR'), process.env);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  await runSeeds();
  console.log('db: seeds applied');
}
