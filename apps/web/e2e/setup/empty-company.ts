// Makes a database of its own for the journeys of the first morning (first-morning.spec.ts): the
// migrations, the seed and one invited Executive, as `invite-executive` makes the first one of a
// new environment. Run as a program by the journey, which cannot load the database package itself:
//   tsx e2e/setup/empty-company.ts <database> <address of the app>
// Its last line is what the journey needs: the addresses for a server on that database and the
// Executive's set-password link.
import { bootstrapExecutive } from '@shakti/db/bootstrap';
import { useEmptyDatabase } from '@shakti/db/testing';
import { memoryKeyValue, memoryMailer } from '@shakti/domain';
import { createAuth } from '../../src/auth/create-auth';

const [name, address, email] = process.argv.slice(2);
if (name === undefined || address === undefined || email === undefined) {
  console.error('usage: empty-company.ts <database> <address of the app> <email>');
  process.exit(1);
}

// The link leads to the server beside the journeys' own.
process.env.BETTER_AUTH_URL = address;
const addresses = await useEmptyDatabase(name);
await bootstrapExecutive({ email, name: 'Kavita Rathore' });

const mailer = memoryMailer();
const auth = createAuth(
  {
    keyValue: memoryKeyValue(),
    mailer,
    fetch: (...args) => fetch(...args),
    now: () => new Date(),
    turnstileSecretKey: '',
  },
  { nextCookies: false },
);
// No headers: an internal call, so the bot check does not apply (see create-auth.ts).
await auth.api.requestPasswordReset({ body: { email, redirectTo: '/set-password' } });
const link = mailer.sent.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
if (link === undefined) throw new Error('no set-password link was made');
console.log(JSON.stringify({ addresses, link }));
process.exit(0);
