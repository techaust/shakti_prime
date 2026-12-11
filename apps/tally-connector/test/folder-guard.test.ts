import { describe, expect, it } from 'vitest';
import {
  aclGuard,
  aclProblems,
  guardedPaths,
  posixProblems,
  readingFrom,
  windowsAclReader,
  WRITE_RIGHTS,
  type AclReading,
} from '../src/folder-guard';

// TC4: the updater replaces the running executable only when its folder is locked to SYSTEM, the
// Administrators and the service's own account (docs/03-roadmap-appendix/phase5.md §9.2). The
// decisions are pure; the ACL reading is behind an interface, faked here.

const SERVICE = 'S-1-5-21-1000-2000-3000-1001';
const USERS = 'S-1-5-32-545';
const AUTHENTICATED = 'S-1-5-11';
const HOME = 'C:\\ProgramData\\ShaktiTallyConnector';
const BIN = `${HOME}\\bin`;
const EXE = `${BIN}\\shakti-tally-connector.exe`;
const PATHS = [HOME, BIN, EXE];

/** Full control, and read and execute, as Windows writes the masks. */
const FULL = 0x1f01ff;
const READ_EXECUTE = 0x1200a9;

function locked(): AclReading {
  return {
    self: SERVICE,
    items: PATHS.map((path) => ({
      path,
      owner: 'S-1-5-32-544',
      rules: [
        { sid: 'S-1-5-18', rights: FULL, allow: true },
        { sid: 'S-1-5-32-544', rights: FULL, allow: true },
        { sid: SERVICE, rights: FULL, allow: true },
        ...(path === HOME ? [] : [{ sid: USERS, rights: READ_EXECUTE, allow: true }]),
      ],
    })),
  };
}

describe('the folder is locked', () => {
  it('to SYSTEM, the Administrators and the service, with Users reading only', () => {
    expect(aclProblems(locked(), PATHS)).toEqual([]);
  });

  it.each([
    ['create files, as %ProgramData% gives Users by inheritance', 0x2],
    ['create folders', 0x4],
    ['delete', 0x10000],
    ['change permissions', 0x40000],
    ['take ownership', 0x80000],
    ['generic write', 0x40000000],
    ['generic all', 0x10000000],
    ['full control', FULL],
  ])('not when another account may %s', (_what, rights) => {
    const reading = locked();
    reading.items[1]?.rules.push({ sid: USERS, rights, allow: true });
    expect(aclProblems(reading, PATHS)).toEqual([`${BIN} ${USERS}`]);
  });

  it('not when the executable alone is writable by another account', () => {
    const reading = locked();
    reading.items[2]?.rules.push({ sid: AUTHENTICATED, rights: 0x116, allow: true });
    expect(aclProblems(reading, PATHS)).toEqual([`${EXE} ${AUTHENTICATED}`]);
  });

  it('not when another account owns a path, since an owner may change its permissions', () => {
    const reading = locked();
    if (reading.items[0] !== undefined) reading.items[0].owner = 'S-1-5-21-1000-2000-3000-1002';
    expect(aclProblems(reading, PATHS)).toEqual([`${HOME} S-1-5-21-1000-2000-3000-1002`]);
  });

  it('not when a path was not read', () => {
    const reading = locked();
    reading.items.pop();
    expect(aclProblems(reading, PATHS)).toEqual([`${EXE} unread`]);
  });

  it('a deny rule grants nothing, and another account reading is no problem', () => {
    const reading = locked();
    reading.items[1]?.rules.push({ sid: USERS, rights: WRITE_RIGHTS, allow: false });
    reading.items[1]?.rules.push({ sid: AUTHENTICATED, rights: READ_EXECUTE, allow: true });
    expect(aclProblems(reading, PATHS)).toEqual([]);
  });

  it('a generic read and execute written as a negative 32-bit mask is no write', () => {
    const reading = locked();
    reading.items[1]?.rules.push({ sid: USERS, rights: -1610612736, allow: true });
    expect(aclProblems(reading, PATHS)).toEqual([]);
  });
});

describe('reading the ACL', () => {
  it('guards the folder above bin, bin and the executable', () => {
    expect(guardedPaths('/srv/connector/bin/shakti-tally-connector')).toEqual([
      '/srv/connector',
      '/srv/connector/bin',
      '/srv/connector/bin/shakti-tally-connector',
    ]);
  });

  it('asks PowerShell with the paths on standard input and reads its answer', async () => {
    const asked: string[] = [];
    const reader = windowsAclReader((script, input) => {
      asked.push(input);
      expect(script).toContain('Get-Acl -LiteralPath');
      return Promise.resolve(JSON.stringify(locked()));
    });
    expect(aclProblems(await reader.read(PATHS), PATHS)).toEqual([]);
    expect(JSON.parse(asked[0] ?? '')).toEqual(PATHS);
  });

  it('takes an answer it cannot read as unsafe', () => {
    expect(aclProblems(readingFrom('nonsense'), PATHS)).toHaveLength(3);
    const odd = { ...locked(), items: [{ path: BIN, owner: 'S-1-5-18', rules: [{ sid: 1 }] }] };
    expect(aclProblems(readingFrom(odd), [BIN])).toEqual([`${BIN} unreadable`]);
  });

  it('a guard whose reading fails answers unsafe', async () => {
    const guard = aclGuard({ read: () => Promise.reject(new Error('no PowerShell')) });
    expect(await guard.problems(EXE)).toEqual(['acl unread']);
  });
});

describe('off Windows', () => {
  it('each path owned by the connector’s user or root, and writable by no one else', () => {
    expect(
      posixProblems(
        [
          { path: '/a', uid: 1000, mode: 0o40700 },
          { path: '/a/bin', uid: 0, mode: 0o40755 },
          { path: '/a/bin/x', uid: 1000, mode: 0o100755 },
        ],
        1000,
      ),
    ).toEqual([]);
    expect(
      posixProblems(
        [
          { path: '/a', uid: 1000, mode: 0o40777 },
          { path: '/a/bin', uid: 1001, mode: 0o40755 },
          { path: '/a/bin/x', uid: 1000, mode: 0o100775 },
        ],
        1000,
      ),
    ).toEqual(['/a', '/a/bin', '/a/bin/x']);
  });
});
