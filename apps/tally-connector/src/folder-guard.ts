import { statSync } from 'node:fs';
import { dirname } from 'node:path';
import { runPowerShell, type PowerShell } from './dpapi';

/**
 * Whether the folder the connector runs from is locked (docs/03-roadmap-appendix/phase5.md §9.2):
 * the updater replaces the running executable, so it does so only when no account but SYSTEM, the
 * Administrators and the service's own account can write the executable, its folder (`bin`, where
 * the download and the trial's file also live) or the folder above it. Subfolders of
 * `%ProgramData%` let every local user create files by inheritance; the install breaks that
 * (README, step 3), and an install that did not is refused here, with `folder_unsafe` in the
 * heartbeat, rather than trusted. The decisions are pure functions; reading the ACL is behind
 * `AclReader`, which Windows answers through PowerShell's `Get-Acl`.
 */

/** One access rule as Windows holds it: who, which rights (the access mask), allow or deny. */
export interface AclRule {
  sid: string;
  rights: number;
  allow: boolean;
}

export interface PathAcl {
  path: string;
  owner: string;
  rules: AclRule[];
}

/** The ACLs of the paths asked for, with the SID of the account the connector runs as. */
export interface AclReading {
  self: string;
  items: PathAcl[];
}

export interface AclReader {
  read(paths: readonly string[]): Promise<AclReading>;
}

/** SYSTEM and the built-in Administrators group: trusted with the folder besides the service. */
export const TRUSTED_SIDS: readonly string[] = ['S-1-5-18', 'S-1-5-32-544'];

/**
 * The access-mask bits that let an account change what is in a file or folder, or who may: write
 * data or add a file, append or add a folder, write extended attributes, delete a child, write
 * attributes, delete, change permissions, take ownership, and the generic all and write rights.
 */
export const WRITE_RIGHTS =
  0x2 | 0x4 | 0x10 | 0x40 | 0x100 | 0x10000 | 0x40000 | 0x80000 | 0x10000000 | 0x40000000;

/**
 * The accounts other than SYSTEM, the Administrators and the service itself that may write one
 * of the paths, or own it (an owner may always change the permissions), as `path sid`; none when
 * the folder is locked. A path the reading does not cover counts as unsafe.
 */
export function aclProblems(reading: AclReading, paths: readonly string[]): string[] {
  const trusted = new Set([...TRUSTED_SIDS, reading.self]);
  const problems: string[] = [];
  for (const path of paths) {
    const acl = reading.items.find((item) => item.path === path);
    if (acl === undefined) {
      problems.push(`${path} unread`);
      continue;
    }
    if (!trusted.has(acl.owner)) problems.push(`${path} ${acl.owner}`);
    for (const rule of acl.rules) {
      if (rule.allow && (rule.rights & WRITE_RIGHTS) !== 0 && !trusted.has(rule.sid)) {
        problems.push(`${path} ${rule.sid}`);
      }
    }
  }
  return problems;
}

/** A path's owner and permission bits, off Windows. */
export interface PosixStat {
  path: string;
  uid: number;
  mode: number;
}

/**
 * Off Windows (a developer's machine): each path owned by the connector's user or root, and
 * writable by neither its group nor anyone else.
 */
export function posixProblems(stats: readonly PosixStat[], uid: number): string[] {
  return stats
    .filter((s) => (s.uid !== uid && s.uid !== 0) || (s.mode & 0o022) !== 0)
    .map((s) => s.path);
}

/** The three paths that must be locked: the folder above `bin`, `bin`, and the executable. */
export function guardedPaths(executable: string): string[] {
  const bin = dirname(executable);
  return [dirname(bin), bin, executable];
}

/** Reads the ACLs through Windows PowerShell; the paths travel on standard input, as JSON. */
export function windowsAclReader(powershell: PowerShell = runPowerShell): AclReader {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '$paths = [Console]::In.ReadToEnd() | ConvertFrom-Json',
    '$sid = [System.Security.Principal.SecurityIdentifier]',
    '$items = foreach ($p in $paths) {',
    '  $acl = Get-Acl -LiteralPath $p',
    '  [pscustomobject]@{',
    '    path = $p',
    '    owner = $acl.GetOwner($sid).Value',
    '    rules = @($acl.GetAccessRules($true, $true, $sid) | ForEach-Object {',
    '      [pscustomobject]@{ sid = $_.IdentityReference.Value; rights = [int64]$_.FileSystemRights;',
    "        allow = ($_.AccessControlType -eq 'Allow') } })",
    '  }',
    '}',
    '$self = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    '[Console]::Out.Write((@{ self = $self; items = @($items) } | ConvertTo-Json -Depth 6 -Compress))',
  ].join('\n');
  return {
    async read(paths) {
      const answer = JSON.parse(await powershell(script, JSON.stringify(paths))) as unknown;
      return readingFrom(answer);
    },
  };
}

/** PowerShell's answer, checked field by field: anything else reads as nothing, so unsafe. */
export function readingFrom(answer: unknown): AclReading {
  const a = (answer ?? {}) as { self?: unknown; items?: unknown };
  const items = Array.isArray(a.items) ? (a.items as unknown[]) : [];
  return {
    self: typeof a.self === 'string' ? a.self : '',
    items: items.flatMap((raw) => {
      const item = (raw ?? {}) as { path?: unknown; owner?: unknown; rules?: unknown };
      if (typeof item.path !== 'string' || typeof item.owner !== 'string') return [];
      const rules = Array.isArray(item.rules) ? (item.rules as unknown[]) : [];
      return [
        {
          path: item.path,
          owner: item.owner,
          rules: rules.flatMap((r) => {
            const rule = (r ?? {}) as { sid?: unknown; rights?: unknown; allow?: unknown };
            return typeof rule.sid === 'string' &&
              typeof rule.rights === 'number' &&
              typeof rule.allow === 'boolean'
              ? [{ sid: rule.sid, rights: rule.rights, allow: rule.allow }]
              : // A rule that does not read is taken as one granting everything to no one known.
                [{ sid: 'unreadable', rights: WRITE_RIGHTS, allow: true }];
          }),
        },
      ];
    }),
  };
}

/** Answers whether the executable's folder is locked; the updater swaps nothing otherwise. */
export interface FolderGuard {
  /** The accounts that make it unsafe, by path; none when it is locked. */
  problems(executable: string): Promise<string[]>;
}

export function aclGuard(reader: AclReader): FolderGuard {
  return {
    async problems(executable) {
      const paths = guardedPaths(executable);
      try {
        return aclProblems(await reader.read(paths), paths);
      } catch {
        return ['acl unread'];
      }
    },
  };
}

export const posixGuard: FolderGuard = {
  problems(executable) {
    const uid = process.getuid?.() ?? -1;
    try {
      const stats = guardedPaths(executable).map((path) => {
        const s = statSync(path);
        return { path, uid: s.uid, mode: s.mode };
      });
      return Promise.resolve(posixProblems(stats, uid));
    } catch {
      return Promise.resolve(['unread']);
    }
  },
};

/** The platform's guard: the ACL on Windows, the permission bits elsewhere. */
export function platformGuard(platform: NodeJS.Platform = process.platform): FolderGuard {
  return platform === 'win32' ? aclGuard(windowsAclReader()) : posixGuard;
}
