// A vendor's people as their form keeps them while a person writes, and as it carries on when a
// colleague changed them meanwhile. They are saved as a set, and each save makes them anew, so a
// person is known here by what is written of them, never by an id.
import type { VendorContactDto, VendorContactsAsRead } from '@shakti/contracts';
import { formatPhone } from './format';

/** A person as the form holds them. */
export interface PersonDraft {
  key: string;
  name: string;
  role: string;
  phone: string;
  email: string;
}

type Person = VendorContactsAsRead['contacts'][number];

export const personAsRead = ({ name, role, phone, email }: VendorContactDto): Person => ({
  name,
  role,
  phone,
  email,
});

export const personDraft = (person: Person, key: string): PersonDraft => ({
  key,
  name: person.name,
  role: person.role ?? '',
  phone: person.phone === null ? '' : formatPhone(person.phone),
  email: person.email ?? '',
});

const FIELDS = ['name', 'role', 'phone', 'email'] as const;

const alike = (a: PersonDraft, b: PersonDraft, field: (typeof FIELDS)[number]) =>
  a[field] !== '' && a[field] === b[field];

/**
 * Whether a person of another name is the same one, their name put right: the number or the email
 * address is theirs, and one more thing is. A number alone may be a shop's, which two people share.
 */
const renamed = (a: PersonDraft, b: PersonDraft) =>
  (alike(a, b, 'phone') && (alike(a, b, 'email') || alike(a, b, 'role'))) ||
  (alike(a, b, 'email') && alike(a, b, 'role'));

/**
 * The vendor's people as they are now, each with the key the form has for the same person: by name
 * first, of everybody, and only then those whose name is another.
 */
export function keyedAlike(
  now: readonly PersonDraft[],
  was: readonly PersonDraft[],
): PersonDraft[] {
  const left = [...was];
  const keys = new Map<PersonDraft, string>();
  const same = [(a: PersonDraft, b: PersonDraft) => alike(a, b, 'name'), renamed];
  for (const is of same) {
    for (const person of now) {
      if (keys.has(person)) continue;
      const at = left.findIndex((old) => is(old, person));
      const [old] = at < 0 ? [] : left.splice(at, 1);
      if (old !== undefined) keys.set(person, old.key);
    }
  }
  return now.map((person) => ({ ...person, key: keys.get(person) ?? person.key }));
}

const byKey = (people: readonly PersonDraft[]) => new Map(people.map((p) => [p.key, p]));

/**
 * The form's people with a colleague's change in them (`now`, from `keyedAlike()`). A box nobody
 * wrote in follows; one a person wrote in stays. Somebody the colleague added is there, somebody
 * they took off goes unless something of theirs was written here, and somebody this person took
 * off or added stays so.
 */
export function followedPeople(
  mine: readonly PersonDraft[],
  was: readonly PersonDraft[],
  now: readonly PersonDraft[],
): PersonDraft[] {
  const before = byKey(was);
  const own = byKey(mine);
  const after = byKey(now);
  return [
    ...now.flatMap((person): PersonDraft[] => {
      const old = before.get(person.key);
      if (old === undefined) return [person];
      const kept = own.get(person.key);
      if (kept === undefined) return [];
      const next = { ...person };
      for (const field of FIELDS) if (kept[field] !== old[field]) next[field] = kept[field];
      return [next];
    }),
    ...mine.filter((person) => {
      if (after.has(person.key)) return false;
      const old = before.get(person.key);
      return old === undefined || FIELDS.some((field) => person[field] !== old[field]);
    }),
  ];
}
