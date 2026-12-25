import type { PermissionGrant, Principal } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { isValidElement, type ReactElement } from 'react';
import { expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import type { ScreenAccess } from '../../../screens/access';

// Why a company's Targets list nobody, by what the person holds in that company (review F5 of
// docs/runs/phase7/vs-insight.md): a manager of one company who leads a team in another is told in
// each what somebody of that company alone is told.

const screen = vi.hoisted(() => ({ now: undefined as ScreenAccess | undefined }));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'targets') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../../../screens/access', () => ({
  screenAccess: () => Promise.resolve(screen.now),
  screenTitle: () => ({}),
  companyNames: () => ({}),
}));
vi.mock('../../../actions/targets', () => ({
  targetsGrid: () =>
    Promise.resolve({
      ok: true,
      data: { period: 'month', startsOn: '2026-12-01', lastStartsOn: '2026-11-01', history: [] },
    }),
}));
vi.mock('../../../components/targets/target-bars', () => ({ targetBars: () => ({}) }));
vi.mock('../../../components/targets/target-choices', () => ({ TargetChoices: () => null }));
vi.mock('../../../components/targets/targets-grid', () => ({ TargetsGrid: () => null }));

const { default: TargetsPage } = await import('./page');

const SELLS: PermissionGrant = { key: 'sales.targets.write', scope: 'entity' };
const TEAM: PermissionGrant = { key: 'sales.targets.write', scope: 'team' };
const PEOPLE: PermissionGrant = { key: 'admin.users.write', scope: 'all' };

/** What the page says of the company, to a person of three whose rights differ in each. */
async function told(company: string): Promise<unknown> {
  const held = [[SELLS], [TEAM], [SELLS, PEOPLE]];
  screen.now = {
    // With every company in view a person holds only what they hold in each of them.
    principal: { entityIds: [1, 2, 3], permissions: [TEAM] } as unknown as Principal,
    access: {
      entities: held.map((grants, i) => ({ entityId: i + 1, entityName: '', grants })),
    } as unknown as ScreenAccess['access'],
    activeEntityId: undefined,
    can: (key, scope) => key === TEAM.key && scope === 'team',
  };
  const page = await TargetsPage({ searchParams: Promise.resolve({ company }) });
  // `DrawnFor` stands round it.
  const { nobody } = (
    page as ReactElement<{ children: ReactElement<{ nobody: ReactElement<{ why: string }> }> }>
  ).props.children.props;
  return isValidElement(nobody) ? nobody.props.why : undefined;
}

it('goes by the person’s rights in the company on the page', async () => {
  expect(await told('1')).toBe('ask_executive');
  expect(await told('2')).toBe('not_in_team');
  expect(await told('3')).toBe('make_team');
});
