import logger from '@nozbe/watermelondb/utils/common/logger';
import { handOverClaim } from '../capture/claims';
import { forgetRecords } from '../sync/engine';
import { storeFolder } from '../test/sqlite-database';
import {
  atOffice,
  during,
  office,
  onPhone,
  Phone,
  say,
  setting,
  sleep,
  sync,
  type App,
  type Person,
  type Plan,
} from './phone';
import { madeOf, newTask, SCENES, type SceneName, type Task } from './scenes';

/*
 * Two people and one phone, days in an order nobody wrote down: any work, any trouble at any step,
 * the app locked and opened, one signing out and the other in. Nothing is at the office twice,
 * nothing the person was told is kept is lost, nobody sees or sends another's, and what stands open
 * at the end can be finished. `WALK_SEED` is the first day played, `WALK_COUNT` how many.
 */

logger.silence();
const folder = storeFolder();
const FIRST = Number(setting('WALK_SEED') ?? 1);
const DAYS = Number(setting('WALK_COUNT') ?? 20);
const ACTS = 14;
/** Far longer than a day takes. */
const DAY_MS = 5 * 60_000;
/** What each day has come to, for one that never ends. */
const going = new Map<number, string>();

/** Numbers that come again in the same order for the same `seed` (mulberry32). */
function dice(seed: number) {
  let a = seed;
  return (sides: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * sides);
  };
}
type Roll = ReturnType<typeof dice>;

/** What befalls the next act, and in words. */
function someTrouble(roll: Roll): { words: string; plan: Plan } {
  const at = 1 + roll(40);
  switch (roll(6)) {
    case 2: {
      const how = roll(2) === 0 ? 'closedBefore' : 'closedAfter';
      return { words: `${how} ${String(at)}`, plan: (n) => (n === at ? how : undefined) };
    }
    case 3: {
      const times = 1 + roll(4);
      return {
        words: `full ${String(at)}, ${String(times)} times`,
        plan: (n, kind) => (kind !== 'net' && n >= at && n < at + times ? 'full' : undefined),
      };
    }
    case 4:
      return { words: 'no signal', plan: (_n, kind) => (kind === 'net' ? 'offline' : undefined) };
    case 5:
      return {
        words: `answers lost from ${String(at)}`,
        plan: (n, kind) => (kind === 'net' && n >= at && n < at + 6 ? 'lost' : undefined),
      };
    default:
      return { words: '', plan: () => undefined };
  }
}

const NAMES = Object.keys(SCENES) as SceneName[];
interface Piece extends Task {
  name: SceneName;
}
/** What names a piece of work on the phone: its claim, or its job. */
const idOf = (piece: Piece) => (piece.name === 'claim' ? piece.claimId : piece.job.id);

async function playDay(seed: number): Promise<string[]> {
  const roll = dice(seed);
  const people = [await office<Person>('person'), await office<Person>('person')] as const;
  const phone = new Phone(folder);
  const words: string[] = [];
  const wrong: string[] = [];
  const work: Piece[] = [];
  let person: Person = people[0];
  const mine = () => work.filter((w) => w.person === person);

  let app: App = await phone.open(person.userId);
  /** The person sees and sends only their own. */
  const onlyTheirs = async () => {
    const ids = new Set(mine().map(idOf));
    const shown = await onPhone(app);
    const claimOf = (kind: string) => (kind.startsWith('claim:') ? kind.slice(6) : undefined);
    const seen = [
      ...shown.kept.map((d) => claimOf(d.kind) ?? d.projectId),
      ...shown.outbox
        .filter((c) => c.owner === person.userId)
        .map((c) => (c.name.startsWith('finance.') ? c.input.id : c.input.projectId)),
    ];
    for (const id of seen) {
      if (typeof id === 'string' && !ids.has(id)) wrong.push('another person’s work is shown');
    }
  };
  const open = async () => {
    app.close();
    app = await phone.open(person.userId);
    await during(app, () => app.checkIn.sendLeftCheckIns(app.engine));
    await onlyTheirs();
  };
  const signInAs = async (next: Person) => {
    await forgetRecords(app.database, app.engine.now());
    person = next;
    await open();
    await sync(app);
  };

  const begin = async (): Promise<[string, () => Promise<void>]> => {
    const name = NAMES[roll(NAMES.length)] ?? 'claim';
    const piece: Piece = { ...(await newTask(person)), name };
    await sync(app);
    await SCENES[name].before?.(app, piece);
    work.push(piece);
    return [name, () => SCENES[name].act(app, piece)];
  };
  const putAway = async () => {
    for (const { claimId } of mine()) {
      if (claimId === undefined) continue;
      await during(app, () => handOverClaim(app.engine, claimId, { left: false }));
    }
    await sync(app);
  };

  for (let i = 0; i < ACTS; i += 1) {
    phone.skew += 61_000;
    const which = roll(10);
    const whose = person === people[0] ? 'A' : 'B';
    if (which === 8) {
      words.push(`${whose} locks`);
      await open();
      continue;
    }
    if (which === 9) {
      words.push(`${whose} signs out`);
      await signInAs(person === people[0] ? people[1] : people[0]);
      continue;
    }
    const [what, act] =
      which < 5
        ? await begin()
        : which < 7
          ? (['sync', () => sync(app)] as const)
          : (['put away', putAway] as const);
    const { words: befalls, plan } = someTrouble(roll);
    const from = app.count();
    app.plan((n, kind, step) => plan(n - from, kind, step));
    words.push(`${whose} ${what}${befalls === '' ? '' : ` (${befalls})`}`);
    going.set(seed, words.join('; '));
    await during(app, act);
    if (roll(3) === 0) await sync(app);
    await sleep(4);
    if (!app.open()) await open();
    else if (befalls.startsWith('full')) await sleep(3_050);
    app.plan(() => undefined);
  }

  going.set(seed, `${words.join('; ')}; the end`);
  // The end of the day: each signs in once more, and nothing is done but what the app does alone.
  for (const next of [person, person === people[0] ? people[1] : people[0]]) {
    await signInAs(next);
    phone.skew += 61_000;
    await sync(app, 3);
    for (const piece of mine().filter((p) => p.name !== 'check-in')) {
      const scene = SCENES[piece.name];
      const at = await madeOf(piece);
      if (scene.made(at) > 1 || at.surveyPhotos > 1) wrong.push(`${piece.name}: twice`);
      if (scene.made(at) === 0 && piece.told === 'done') {
        wrong.push(`${piece.name}: told that it is kept, and not at the office`);
      }
    }
    // Check-ins are of no job: they are counted.
    const checkIns = mine().filter((p) => p.name === 'check-in');
    const times = (await atOffice(person.userId)).checkIns.map((c) => c.at);
    if (new Set(times).size < times.length || times.length > checkIns.length) {
      wrong.push('check-in: twice');
    }
    if (times.length < checkIns.filter((p) => p.told === 'done').length) {
      wrong.push('check-in: told that it is kept, and not at the office');
    }
    // What stands open is finished.
    for (const piece of mine().filter((p) => p.name !== 'check-in')) {
      const scene = SCENES[piece.name];
      const finished = async () => {
        const at = await madeOf(piece);
        return scene.made(at) === 1 && scene.whole?.(at) !== false;
      };
      for (let tries = 0; tries < 2 && !(await finished()); tries += 1) {
        await scene.act(app, piece);
        phone.skew += 61_000;
        await sync(app, 2);
      }
      if (!(await finished())) wrong.push(`${piece.name}: cannot be finished`);
    }
    const { outbox } = await onPhone(app);
    const left = outbox.filter((c) => c.owner === person.userId && c.status !== 'sent');
    if (left.length > 0) wrong.push(`left: ${left.map((c) => `${c.name} ${c.status}`).join(', ')}`);
  }
  phone.skew += 24 * 60 * 60_000;
  await sync(app, 2);
  if ((await onPhone(app)).leftFiles.length > 0) wrong.push('a file stays that nothing sends');
  app.close();
  return wrong.map((what) => `day ${String(seed)}: ${what} (${words.join('; ')})`);
}

/** A day that never ends is a fault too: something waits for what nobody will do. */
const withinTime = (seed: number, day: Promise<string[]>): Promise<string[]> =>
  Promise.race([
    day,
    sleep(DAY_MS).then(() => [`day ${String(seed)}: never ended (${going.get(seed) ?? ''})`]),
  ]);

it(
  'two people on one phone, in any order and any trouble',
  async () => {
    const wrong: string[] = [];
    let next = FIRST;
    const player = async () => {
      while (next < FIRST + DAYS) {
        const seed = next;
        next += 1;
        const found = await withinTime(seed, playDay(seed));
        for (const line of found) say(line);
        wrong.push(...found);
      }
    };
    await Promise.all(Array.from({ length: 6 }, player));
    say(`days ${String(FIRST)} to ${String(FIRST + DAYS - 1)} played`);
    expect(wrong).toEqual([]);
  },
  3 * 60 * 60_000,
);
