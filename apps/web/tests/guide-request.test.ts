import {
  guideVersion,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { guideFileIds, memoryFileStore, uploadKey, type FileStore } from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTo, fromPageOf } from './support/from-page';

// The help panel's request for a role guide outside a Next.js request (HP1,
// docs/03-roadmap-appendix/phase7.md §4), as list-actions.test.ts runs its actions: the headers,
// the signed-in caller and the file store are stand-ins; the command and the database are real.
const state = vi.hoisted(
  (): { principal: Principal | undefined; store: FileStore | undefined } => ({
    principal: undefined,
    store: undefined,
  }),
);
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  TWO_FACTOR_PENDING_COOKIE: 'shakti.two_factor',
  currentPrincipal: () => Promise.resolve(state.principal),
  currentPrincipalQuietly: () => Promise.resolve(state.principal),
  currentSession: () => Promise.resolve(undefined),
  forgetPrincipal: () => Promise.resolve(),
}));
vi.mock('../src/files/store', () => ({ fileStore: () => state.store }));

const { requestGuide } = await import('../src/actions/help');
const { guideEdition } = await import('../src/print/guide-edition');

const ENTITY = 2;
let ids: string[];
/** What the panel sends beside its input. */
const sent = () => fromPageOf(state.principal, newId());

/** The guide's print number `print`, stored in `bucket`. */
const printed = (print: number, bucket: string) => {
  const id = ids[print] ?? '';
  return asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, scan_result, created_by)
             values (${id}, ${ENTITY}, 'role_guide', ${bucket},
                     ${uploadKey(ENTITY, 'role_guide', id, 'application/pdf')}, 'Guide.pdf',
                     'application/pdf', 10, ${'a'.repeat(64)}, 'ready',
                     ${m.json({ documentVersion: guideVersion('tele-caller') })},
                     ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
};
const forget = () => asMigrator((m) => m`delete from files where id in ${m(ids)}`);

beforeAll(async () => {
  ids = guideFileIds(ENTITY, 'tele-caller', await guideEdition('tele-caller'));
  state.principal = await createTestPrincipal('tele_caller_cc', [ENTITY]);
});
beforeEach(forget);
afterAll(async () => {
  await forget();
  await closeDb();
});

describe('asking for a role guide from the help panel', () => {
  it('hands back the current guide only from the store this app opens files from', async () => {
    state.store = memoryFileStore('guides-new');
    await printed(0, 'guides-old');
    await printed(1, 'guides-new');
    expect(await requestGuide({}, sent())).toEqual(
      answerTo(state.principal, {
        ok: true,
        data: { fileId: ids[1], guide: 'tele-caller' },
      }),
    );
    state.store = memoryFileStore('guides-old');
    expect(await requestGuide({}, sent())).toMatchObject({ ok: true, data: { fileId: ids[0] } });
  });

  it('takes no bucket or edition from the browser, and is refused where no store exists', async () => {
    state.store = memoryFileStore('guides-new');
    for (const given of [{ bucket: 'guides-old' }, { edition: 'a'.repeat(64) }]) {
      expect(await requestGuide(given, sent())).toMatchObject({
        ok: false,
        error: 'validation_failed',
      });
    }
    state.store = undefined;
    expect(await requestGuide({}, sent())).toMatchObject({ ok: false, error: 'files_unavailable' });
  });
});
