import {
  STAFF_ROLE_KEYS,
  type PermissionGrant,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import { asMigrator, closeDb, principalFor } from '@shakti/db/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The list of the settings (`/settings`): who opens it and which lines they get, from the grants
// the database holds for each role. The caller's session is the stand-in; the guard is the page's.

const request: { session: { principal: Principal; access: unknown } | undefined } = {
  session: undefined,
};
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.session?.principal),
  currentSession: () => Promise.resolve(request.session),
}));
const { settingsAccess, settingsTitle } = await import('../src/screens/settings-access');

const grants = {} as Record<StaffRoleKey, PermissionGrant[]>;

beforeAll(async () => {
  const rows = await asMigrator(
    (m) => m<
      { role: StaffRoleKey; key: PermissionGrant['key']; scope: PermissionGrant['scope'] }[]
    >`
      select r.key as role, rp.permission_key as key, rp.scope
        from role_permissions rp join roles r on r.id = rp.role_id`,
  );
  for (const role of STAFF_ROLE_KEYS) {
    grants[role] = rows.filter((r) => r.role === role).map(({ key, scope }) => ({ key, scope }));
  }
});
afterAll(closeDb);
beforeEach(() => {
  request.session = undefined;
});

function signIn(role: StaffRoleKey, permissions = grants[role]) {
  request.session = { principal: principalFor(role, [1], { permissions }), access: {} };
}
const lines = async () =>
  (await settingsAccess()).flatMap((group) =>
    group.lines.map((line) => `${line.key} ${line.screens.map((s) => s.href).join(' ')}`),
  );
/** What Next.js throws for a page that is not there, or for one that sends the caller elsewhere. */
const answer = async () => {
  try {
    await settingsAccess();
  } catch (error) {
    return (error as { digest?: string }).digest;
  }
  return 'open';
};

const EXECUTIVE = [
  'companies /settings/companies',
  'pricesAndTax /settings/tax',
  'messageTemplates /settings/whatsapp-templates',
  'paymentTerms /settings/payment-terms',
  'lenders /settings/lenders',
  'pipelinesAndStages /settings/pipelines',
  'callResults /settings/call-results',
  'leadSources /settings/lead-sources',
  'referralPartners /settings/referrals',
  'projectSteps /settings/project-steps',
  'checklists /settings/checklists',
  'papersToCollect /settings/document-requirements',
  'teamMembers /admin/users',
  'teams /admin/teams',
  'roles /admin/roles',
  'shiftsLeaveAndHolidays /hr/shifts /hr/leave-types /hr/holidays',
  'offices /hr/offices',
  'incentiveRules /hr/incentive-rules',
  'privacyCases /admin/privacy',
  'activityLog /admin/activity',
  'isEverythingWorking /admin/integrations',
  'tally /admin/integrations/tally',
  'bringInAFile /imports',
  'assistants /admin/agents',
];
const named = (...keys: string[]) => EXECUTIVE.filter((l) => keys.includes(l.split(' ')[0] ?? ''));

describe('the list of the settings, for each role as the database holds it', () => {
  it.each([
    ['executive', EXECUTIVE],
    ['hr_admin', named('shiftsLeaveAndHolidays', 'offices', 'incentiveRules')],
    ['general_manager', named('privacyCases', 'activityLog', 'bringInAFile', 'assistants')],
    ['accounts', named('pricesAndTax', 'activityLog')],
  ] as const)('%s gets the lines its grants open', async (role, expected) => {
    signIn(role);
    expect(await lines()).toEqual(expected);
    expect(await settingsTitle('Settings')).toEqual({ title: 'Settings' });
  });

  it('is not found, and not named in the tab, for a role with no setting', async () => {
    const without = STAFF_ROLE_KEYS.filter(
      (role) => !['executive', 'hr_admin', 'general_manager', 'accounts'].includes(role),
    );
    expect(without).toHaveLength(7);
    for (const role of without) {
      signIn(role);
      expect(await answer(), role).toBe('NEXT_HTTP_ERROR_FALLBACK;404');
      expect(await settingsTitle('Settings'), role).toEqual({});
    }
  });

  it('follows a role whose grants an Executive changed', async () => {
    signIn('accounts', [{ key: 'audit.read', scope: 'entity' }]);
    expect(await lines()).toEqual(['activityLog /admin/activity']);
    signIn('accounts', []);
    expect(await answer()).toBe('NEXT_HTTP_ERROR_FALLBACK;404');
    signIn('store_manager', [{ key: 'imports.write', scope: 'entity' }]);
    expect(await lines()).toEqual(['bringInAFile /imports']);
  });

  it('sends a caller with no session to sign in', async () => {
    expect(await answer()).toContain('/sign-in');
    expect(await settingsTitle('Settings')).toEqual({});
  });

  it('is the guard the page asks before it says anything', () => {
    const page = readFileSync(
      join(import.meta.dirname, '..', 'src', 'app', '(bos)', 'settings', 'page.tsx'),
      'utf8',
    );
    expect(page).toMatch(
      /async function SettingsPage\(\) \{\s*const groups = await settingsAccess\(\);/,
    );
    expect(page).toContain('return settingsTitle(');
  });
});
