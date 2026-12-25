import logger from '@nozbe/watermelondb/utils/common/logger';
import {
  chooseVersion,
  giveUpRefused,
  handOverClaim,
  openRefusedClaim,
  changeClaim,
  sendClaim,
} from '../capture/claims';
import { storeFolder } from '../test/sqlite-database';
import {
  during,
  office,
  onPhone,
  say,
  setting,
  Phone,
  sleep,
  sync,
  type App,
  type AtOffice,
  type OnPhone,
  type Plan,
} from './phone';
import {
  canChange,
  madeOf,
  newTask,
  rowOf,
  SCENES,
  spend,
  workOf,
  type SceneName,
  type Task,
} from './scenes';

/*
 * Each piece of the person's work, the trouble at each of its steps in turn, against the office's
 * real routes. It is at the office once and whole in the end, and whenever the person was told that
 * it is kept, with nothing more done; told that it is not, none of it goes.
 *
 * `WALK_TROUBLES` and `WALK_WORKS` choose; `WALK_EVERY` takes each n-th step.
 */

logger.silence();
const folder = storeFolder();
const MOST_STEPS = 60;

const TROUBLES: Readonly<Record<string, (at: number) => Plan>> = {
  closedBefore: (at) => (n) => (n === at ? 'closedBefore' : undefined),
  closedAfter: (at) => (n) => (n === at ? 'closedAfter' : undefined),
  full: (at) => (n) => (n === at ? 'full' : undefined),
  fullThrice: (at) => (n) => (n >= at && n < at + 3 ? 'full' : undefined),
  fullThenClosed: (at) => (n) => (n === at ? 'full' : n === at + 1 ? 'closedBefore' : undefined),
  offline: (at) => (n) => (n === at ? 'offline' : undefined),
  lost: (at) => (n) => (n === at ? 'lost' : undefined),
};
/** What befalls only the store and the files, or only the calls. */
const befalls: (plan: Plan) => Plan = (plan) => (n, kind, step) => {
  const trouble = plan(n, kind, step);
  const ofCalls = trouble === 'offline' || trouble === 'lost';
  return (trouble === 'full' && kind === 'net') || (ofCalls && kind !== 'net')
    ? undefined
    : trouble;
};

/** What is wrong of a piece of work, before it is gone on with and after. */
interface Work {
  arrange: (app: App, task: Task) => Promise<void>;
  act: (app: App, task: Task) => Promise<void>;
  /** Gone on with by the person, once or twice, until it stands as it should. */
  goOn: (app: App, task: Task) => Promise<void>;
  before: (at: AtOffice, phone: OnPhone, task: Task) => (string | false)[];
  after: (at: AtOffice, phone: OnPhone, task: Task) => (string | false)[];
}

const sceneWork = (name: SceneName): Work => {
  const scene = SCENES[name];
  const twice = (at: AtOffice) => (scene.made(at) > 1 || at.surveyPhotos > 1) && 'twice';
  return {
    arrange: (app, task) => scene.before?.(app, task) ?? Promise.resolve(),
    act: (app, task) => scene.act(app, task),
    async goOn(app, task) {
      const at = await madeOf(task);
      const phone = await onPhone(app);
      const done = scene.made(at) > 0 && scene.whole?.(at) !== false && !scene.open(phone);
      if (done) return;
      if (scene.made(at) === 0) scene.again?.(task);
      await scene.act(app, task);
    },
    before: (at, phone, task) => {
      const made = scene.made(at) > 0;
      const words = JSON.stringify([at.claims, phone.outbox, phone.kept]);
      return [
        twice(at),
        !made && task.told === 'done' && 'told that it is kept, and not at the office',
        // A claim is kept in two parts: not sent for approval, it is a draft at the office.
        task.told === 'failed' && made && scene.whole?.(at) !== false && 'told not, and it went',
        !made && task.told === 'closed' && phone.kept.length > 0 && !scene.open(phone) && 'gone',
        made && scene.shown?.(phone, task) === false && 'at the office, and the job asks for it',
        ...[...task.typed].map((what) => !words.includes(what) && `a spend is lost: ${what}`),
      ];
    },
    after: (at, phone, task) => [
      twice(at),
      scene.made(at) !== 1 && 'not at the office',
      scene.whole?.(at) === false && 'not whole at the office',
      scene.open(phone) && 'still open on the phone',
      scene.shown?.(phone, task) === false && 'the job asks for it again',
      phone.outbox.some((c) => c.status !== 'sent') && 'left on the phone',
    ],
  };
};

const spendsOf = (at: AtOffice) =>
  (at.claims[0]?.lines ?? [])
    .map((l) => l.description)
    .sort()
    .join(', ');
const stateOf = (at: AtOffice) => at.claims[0]?.state ?? 'none';
const is = (at: AtOffice, state: string, spends: string) =>
  (stateOf(at) !== state || spendsOf(at) !== spends) &&
  `at the office: ${stateOf(at)}, ${spendsOf(at)}`;
const send = async (app: App, task: Task) => {
  const work = await workOf(app, task.claimId ?? '');
  task.told = (await during(app, () => sendClaim(app.engine, work))).how;
};
const putAway = (app: App, task: Task) =>
  during(app, () => handOverClaim(app.engine, task.claimId ?? '', { left: true }));

/** The person is off the job of a spend, so the office refuses what names it. */
async function refusedFor(app: App, task: Task): Promise<void> {
  await spend(app, task, 'for the job', task.job.id);
  await send(app, task);
  await office('unassign', { jobId: task.job.id, userId: task.person.userId });
  await sync(app, 2);
  const row = await rowOf(app, task.claimId ?? '');
  if (row?.standing !== 'refused') throw new Error(`the office took it: ${JSON.stringify(row)}`);
}
async function giveUp(app: App, task: Task): Promise<void> {
  const row = await rowOf(app, task.claimId ?? '');
  if (row?.standing !== 'refused') return;
  task.told = (await during(app, () => giveUpRefused(app.engine, task.claimId ?? ''))).how;
}
const nothingLeft = (phone: OnPhone) =>
  (phone.kept.length > 0 || phone.outbox.some((c) => c.status !== 'sent')) && 'not gone';

async function putRight(app: App, task: Task): Promise<void> {
  const id = task.claimId ?? '';
  if (!(await canChange(app, id))) return;
  if ((await during(app, () => openRefusedClaim(app.engine, id))).how !== 'done') return;
  changeClaim(app.engine, await workOf(app, id), (now) => ({
    ...now,
    claim: now.claim && {
      ...now.claim,
      lines: now.claim.lines.map((l) => ({ ...l, projectId: null })),
    },
  }));
  await spend(app, task, 'typed since');
  if (app.open() && (await canChange(app, id))) await send(app, task);
}

/** Two versions of a claim: a spend on the website, another here, sent for approval. */
async function twoVersions(app: App, task: Task): Promise<void> {
  await spend(app, task, 'first');
  await putAway(app, task);
  await sync(app, 2);
  const website = await new Phone(folder).open(app.owner);
  await sync(website);
  await spend(website, { ...task, typed: new Set() }, 'website');
  await putAway(website, task);
  await sync(website, 2);
  website.close();
  await spend(app, task, 'mine');
  await send(app, task);
}
const choosing = (side: 'mine' | 'theirs'): Work => {
  const choose = async (app: App, task: Task) => {
    if (task.pressed !== true) await sync(app);
    if (!app.open()) return;
    const [item] = await app.engine.toCheck();
    if (item === undefined) return;
    task.pressed = true;
    await during(app, () => chooseVersion(app.engine, item, side));
  };
  return {
    arrange: twoVersions,
    act: choose,
    goOn: choose,
    before: (at, _phone, task) => [
      task.pressed !== true && !spendsOf(at).includes('website') && 'written over with no question',
    ],
    after: (at, phone, task) => [
      task.pressed !== true && 'never asked',
      is(at, 'submitted', side === 'mine' ? 'first, mine' : 'first, website'),
      phone.outbox.some((c) => c.status !== 'sent') && 'left on the phone',
    ],
  };
};

const WORKS: Readonly<Record<string, Work>> = {
  ...Object.fromEntries((Object.keys(SCENES) as SceneName[]).map((n) => [n, sceneWork(n)])),
  'a refused claim put right': {
    arrange: refusedFor,
    act: putRight,
    goOn: putRight,
    before: (at, phone, task) => {
      const words = JSON.stringify([at.claims, phone.outbox, phone.kept]);
      return [...task.typed].map((what) => !words.includes(what) && `a spend is lost: ${what}`);
    },
    after: (at, phone) => [
      is(at, 'submitted', 'for the job, typed since'),
      at.claims.length > 1 && 'twice',
      nothingLeft(phone),
    ],
  },
  'a refused claim given up': {
    arrange: refusedFor,
    act: giveUp,
    goOn: giveUp,
    before: (at, phone, task) => [
      at.claims.length > 0 && 'sent, though given up',
      task.told === 'done' && nothingLeft(phone),
    ],
    after: (at, phone) => [at.claims.length > 0 && 'sent, though given up', nothingLeft(phone)],
  },
  'a refused change given up': {
    async arrange(app, task) {
      await spend(app, task, 'first');
      await putAway(app, task);
      await sync(app, 2);
      await refusedFor(app, task);
    },
    act: giveUp,
    goOn: giveUp,
    before: (at) => [is(at, 'draft', 'first')],
    after: (at, phone) => [is(at, 'draft', 'first'), nothingLeft(phone)],
  },
  'mine of two versions': choosing('mine'),
  'theirs of two versions': choosing('theirs'),
};

const chosen = (from: string | undefined, all: readonly string[]) =>
  from === undefined || from === '' ? all : from.split(',').map((name) => name.trim());
const every = Number(setting('WALK_EVERY') ?? 1);
const troubles = chosen(setting('WALK_TROUBLES'), Object.keys(TROUBLES));
const works = chosen(setting('WALK_WORKS'), Object.keys(WORKS));

/** Plays one case; answers what was wrong, or undefined where the work has no such step. */
async function play(name: string, trouble: string, at: number): Promise<string[] | undefined> {
  const work = WORKS[name];
  const plan = TROUBLES[trouble]?.(at);
  if (work === undefined || plan === undefined) throw new Error(`no walk ${name}, ${trouble}`);
  const task = await newTask();
  const phone = new Phone(folder);
  let app = await phone.open(task.person.userId);
  await sync(app);
  await work.arrange(app, task);
  const from = app.count();
  app.plan(befalls((n, kind, step) => plan(n - from, kind, step)));
  await during(app, () => work.act(app, task));
  await sleep(5);
  await sync(app);
  const befell = app.befell();
  if (befell === undefined) {
    app.close();
    return undefined;
  }
  app.plan(() => undefined);
  if (!app.open()) app = await phone.open(task.person.userId);
  // The phone has room again, and what is typed is tried again within three seconds.
  else if (trouble.startsWith('full')) await sleep(3_100);
  const goOn = async (later = 61_000) => {
    await during(app, () => app.checkIn.sendLeftCheckIns(app.engine));
    phone.skew += later;
    await sync(app, 2);
  };
  /** What is wrong with it as it stands now, in words. */
  const look = async (judge: Work['before']): Promise<string[]> => {
    const shown = await onPhone(app);
    return [
      ...judge(await madeOf(task), shown, task),
      shown.lostFiles > 0 && 'a photo waits whose file is gone',
    ].filter((what) => what !== false);
  };
  await goOn();
  const wrong = (await look(work.before)).map((what) => `as it was left: ${what}`);
  let left = await look(work.after);
  for (let i = 0; i < 2 && left.length > 0; i += 1) {
    await work.goOn(app, task);
    await goOn();
    left = await look(work.after);
  }
  // The folder is looked through once a day.
  if ((await onPhone(app)).leftFiles.length > 0) await goOn(24 * 60 * 60_000);
  if ((await onPhone(app)).leftFiles.length > 0) left.push('a file stays that nothing sends');
  wrong.push(...left.map((what) => `gone on with: ${what}`));
  app.close();
  return wrong.map((what) => `${name}, step ${String(at)}, ${befell}, ${what}`);
}

it.each(works.flatMap((name) => troubles.map((trouble): [string, string] => [name, trouble])))(
  '%s: %s at each step',
  async (name, trouble) => {
    const wrong: string[] = [];
    let [next, played, over] = [1, 0, false];
    const one = async () => {
      while (!over && next <= MOST_STEPS) {
        const at = next;
        next += every;
        const found = await play(name, trouble, at);
        // The calls and the rest are counted in one row: only a close befalls every step.
        if (found === undefined) over ||= trouble.startsWith('closed');
        else played += 1;
        wrong.push(...(found ?? []));
      }
    };
    await Promise.all(Array.from({ length: 6 }, one));
    say(`${name}, ${trouble}: ${String(played)} cases`);
    expect(wrong).toEqual([]);
    expect(played).toBeGreaterThan(0);
  },
  30 * 60_000,
);
