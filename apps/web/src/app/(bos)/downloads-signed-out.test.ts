import { DomainError, type Principal } from '@shakti/contracts';
import type * as Domain from '@shakti/domain';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leadsTo } from '../../../tests/support/leads-to';

// A file a person downloads by its address, opened after the sign-in ended (docs/07-security.md
// §2): the browser shows whatever the address answers, so an answer without a page is an empty tab.
// It leads to the sign-in page, which brings the person back.

// The first test loads the route with all it imports, slow beside other checks.
vi.setConfig({ testTimeout: 60_000 });

const session = vi.hoisted((): { caller: () => Promise<Principal | undefined> } => ({
  caller: () => Promise.resolve(undefined),
}));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('../../auth/current-principal', () => ({
  currentPrincipal: () => session.caller(),
}));
/** Every way these routes have to the database and to the stored files. */
const reads = vi.hoisted(() => ({ query: vi.fn(), command: vi.fn(), store: vi.fn() }));
vi.mock('@shakti/domain', async (original) => ({
  ...(await original<typeof Domain>()),
  executeQuery: reads.query,
  executeCommand: reads.command,
}));
vi.mock('../../files/store', () => ({ fileStore: reads.store }));

const ID = '0190a0b0-0000-7000-8000-000000000001';

/**
 * Every address of the staff pages that answers a file, with where the person comes back to: the
 * screen the file is on, where the way back cannot carry which file it was, else the file.
 */
const DOWNLOADS = [
  {
    file: 'hr/salary-sheets/[month]/file/route.ts',
    load: () => import('./hr/salary-sheets/[month]/file/route'),
    params: { month: '2026-10' },
    address: `/hr/salary-sheets/2026-10/file?company=1&sheet=${ID}`,
    back: '/hr/salary-sheets/2026-10',
  },
  {
    file: 'procurement/orders/[id]/pdf/route.ts',
    load: () => import('./procurement/orders/[id]/pdf/route'),
    params: { id: ID },
    address: `/procurement/orders/${ID}/pdf?download=1`,
    back: `/procurement/orders/${ID}/pdf`,
  },
] as const;

const open = async (download: (typeof DOWNLOADS)[number]) => {
  const { GET } = (await download.load()) as {
    GET: (request: Request, context: { params: Promise<object> }) => Promise<Response>;
  };
  return leadsTo(
    GET(new Request(`http://localhost:3000${download.address}`), {
      params: Promise.resolve(download.params),
    }),
  );
};

beforeEach(() => {
  session.caller = () => Promise.resolve(undefined);
  vi.clearAllMocks();
});
const nothingRead = () => {
  for (const read of Object.values(reads)) expect(read).not.toHaveBeenCalled();
};

describe('a download opened after the sign-in ended', () => {
  it('is one of the routes of the staff pages listed here', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const routes = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return routes(path);
        return name === 'route.ts' ? [relative(here, path)] : [];
      });
    expect(routes(here).sort()).toEqual(DOWNLOADS.map((d) => d.file).sort());
  });

  it.each(DOWNLOADS)('leads from $file to the sign-in page and back', async (d) => {
    expect(await open(d)).toBe(
      `/sign-in?reason=session_ended&returnTo=${encodeURIComponent(d.back)}`,
    );
    nothingRead();
  });

  it.each(DOWNLOADS)('leads from $file to the code screen before the app is set up', async (d) => {
    session.caller = () =>
      Promise.reject(new DomainError('unauthorized', 'enrol first', { reason: 'totp_required' }));
    expect(await open(d)).toBe('/two-factor');
    nothingRead();
  });

  it('takes no salary sheet for the person signed in from a page of somebody else', async () => {
    session.caller = () => Promise.resolve({ id: 'birju', entityIds: [1] } as unknown as Principal);
    const sheet = DOWNLOADS[0];
    for (const said of ['', '&drawnFor=asha', '&drawnFor=']) {
      expect(await open({ ...sheet, address: sheet.address + said } as never)).toBe(sheet.back);
    }
    nothingRead();
  });

  it.each(DOWNLOADS)('says from $file when the sign-in could not be looked up', async (d) => {
    const down = new Error('the database is away');
    session.caller = () => Promise.reject(down);
    await expect(open(d)).rejects.toBe(down);
  });

  it.each(DOWNLOADS)('says in words from $file that there is no such file', async (d) => {
    const { GET } = (await d.load()) as {
      GET: (request: Request, context: { params: Promise<object> }) => Promise<Response>;
    };
    const response = await GET(new Request(`http://localhost:3000${d.back}?company=none`), {
      params: Promise.resolve({ id: 'none', month: 'none' }),
    });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("We couldn't find this. It may have been removed.");
  });
});
