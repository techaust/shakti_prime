// The made-up people and places of the load runs and the volume seed: names and villages put
// together from invented syllables, as the spikes make them (docs/04-architecture-appendix/
// lists.md), so no row names a real person or place, and mobile numbers in a block of their own.
// Pure, with no k6 import: the k6 scripts and the seed (`seed/`) share it.

const FIRST = ['Ravok', 'Keluv', 'Mivra', 'Tanvor', 'Joruk', 'Pavid', 'Sanko', 'Dilum', 'Herav'];
const LAST = ['Kantarvi', 'Velorin', 'Dharvik', 'Sumelok', 'Tordan', 'Pakhrin', 'Lovantu'];
const PLACE = ['Kherovan', 'Balvanti', 'Sotikul', 'Mandravi', 'Rupalko', 'Tikhalam', 'Verajun'];

/** How many distinct mobile numbers the block holds. */
export const NUMBER_SPACE = 100_000_000;

/**
 * The n-th made-up mobile number, `+91 70` followed by eight digits: unique for every n below
 * `NUMBER_SPACE`, spread through the block (7,919 is prime to it), so neighbouring n differ in
 * many digits, as real numbers do. The spikes use `+91 7` and the journeys `+91 9`.
 */
export function madeUpMobile(n) {
  const k = (((Math.floor(n) * 7_919) % NUMBER_SPACE) + NUMBER_SPACE) % NUMBER_SPACE;
  return `70${String(k).padStart(8, '0')}`;
}

/** The n-th made-up person: a two-part name, a village and a PIN code of Rajasthan's 3xxxxx. */
export function madeUpPerson(n) {
  const i = Math.abs(Math.floor(n));
  const first = FIRST[i % FIRST.length];
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length];
  const place = PLACE[i % PLACE.length];
  return {
    name: `${first} ${last}`,
    village: `${place} ${String(Math.floor(i / 64) % 250)}`,
    pin: String(301_001 + (i % 4_000)),
  };
}

/** A text a person might type into ⌘K: part of a made-up name or village, or four digits. */
export function madeUpSearch(n) {
  const i = Math.abs(Math.floor(n));
  const person = madeUpPerson(i);
  switch (i % 4) {
    case 0:
      return person.name;
    case 1:
      return person.name.split(' ')[1];
    case 2:
      return person.village.split(' ')[0];
    default:
      return madeUpMobile(i).slice(-4);
  }
}
