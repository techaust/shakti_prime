// Makes a database of its own for the journeys of the first morning (first-morning.spec.ts): the
// migrations and the seed alone. Run as a program by the journey, which cannot load the database
// package itself:
//   tsx e2e/setup/empty-company.ts <database>
// Its last line is what the journey needs: the addresses for a server on that database.
import { makeEmptyDatabase } from '@shakti/db/testing';

const [name] = process.argv.slice(2);
if (name === undefined) {
  console.error('usage: empty-company.ts <database>');
  process.exit(1);
}
const addresses = await makeEmptyDatabase(name);
process.stdout.write(`${JSON.stringify(addresses)}\n`, () => process.exit(0));
