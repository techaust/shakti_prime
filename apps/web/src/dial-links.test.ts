import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// A link that dials (`tel:`) asks nothing: not the calling hours, not the customer's consent, not
// the do-not-disturb list, and nobody saves a result for its call. So a customer's number is dialled
// one way alone, by Call on a lead, which asks all three before it shows the number
// (docs/07-security.md §7). Whoever is not a customer may stand here with the reason.

const MAY_DIAL: Readonly<Record<string, string>> = {
  'components/calling/call-area.tsx': 'the one way: the number Call showed, once every rule passed',
  'components/procurement/call-button.tsx': 'a vendor',
  'components/privacy/grievance-contact-list.tsx': 'our own grievance officer',
};

/**
 * Customers' numbers that still dial by a plain link, each with whose work takes it out. They are
 * offered only where the do-not-disturb list and the consent allow it; the hours are not asked.
 */
const STILL_TO_GO: Readonly<Record<string, string>> = {
  'components/customers/account-screen.tsx': 'the customer’s page: vs-customers',
  'components/finance/call-button.tsx': 'the customer of an unpaid order: the area of money',
  'components/orders/order-aside.tsx': 'the customer of an order: the area of orders',
  'components/projects/project-beside.tsx': 'the customer of a project: the area of projects',
  'components/schedule/customer-beside.tsx': 'the customer of a visit: the area of visits',
};

const here = import.meta.dirname;
const dialling = readdirSync(here, { recursive: true, encoding: 'utf8' })
  .map((file) => file.split(path.sep).join('/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .filter((file) => {
    // What a comment says of such a link is no link.
    const code = readFileSync(path.join(here, file), 'utf8').replace(
      /\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm,
      '',
    );
    return /['"`]tel:/.test(code);
  })
  .sort();

describe('links that dial', () => {
  it('dial no customer but by Call on a lead', () => {
    expect(dialling).toEqual([...Object.keys(MAY_DIAL), ...Object.keys(STILL_TO_GO)].sort());
  });
});
