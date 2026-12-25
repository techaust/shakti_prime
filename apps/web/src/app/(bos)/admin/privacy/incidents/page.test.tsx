import { newId, type IncidentPhoneDto, type PermissionGrant } from '@shakti/contracts';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LostPhoneBand } from '../../../../../components/privacy/lost-phone-band';
import {
  PrivacyIncidentsScreen,
  RecordIncident,
} from '../../../../../components/privacy/privacy-incidents-screen';
import { FailureMessage } from '../../../../../components/screens/failure';

// fu-phone-empty: which entry the register opens for a lost phone (`?phone=`), and for whom. The
// answers are stand-ins; the read itself is proved on the database (phone-register.test.ts).

const reads = vi.hoisted(() => ({ getIncidentPhone: vi.fn(), listPrivacyIncidents: vi.fn() }));
const grants = vi.hoisted((): { permissions: PermissionGrant[] } => ({ permissions: [] }));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
  useRouter: () => ({}),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock('../../../../../auth/current-principal', () => ({
  currentSession: () =>
    Promise.resolve({
      principal: { kind: 'user', entityIds: [1, 2, 3], permissions: grants.permissions },
      access: {
        entities: [
          { entityId: 1, entityName: 'Shakti Supreme' },
          { entityId: 2, entityName: 'Shakti Motor Pumps' },
          { entityId: 3, entityName: 'Agro Solar Hub' },
        ],
      },
    }),
}));
vi.mock('../../../../../actions/privacy', () => reads);

const { default: PrivacyIncidentsPage } = await import('./page');

const READ = { key: 'privacy.read', scope: 'entity' } as const;
const WRITE = { key: 'privacy.write', scope: 'all' } as const;
const phoneId = newId();
const made = newId();
const phone = (companies: IncidentPhoneDto['companies']) => ({
  ok: true,
  data: { id: phoneId, companies },
});

async function open(query: Record<string, string>) {
  const page = (await PrivacyIncidentsPage({
    searchParams: Promise.resolve(query),
  })) as ReactElement<{ primary?: ReactElement; children: ReactNode }>;
  const parts = Children.toArray(page.props.children).filter((part) => isValidElement(part));
  const of = (type: unknown) =>
    parts.find((part) => part.type === type)?.props as Record<string, unknown> | undefined;
  return {
    button: page.props.primary as ReactElement<Parameters<typeof RecordIncident>[0]> | undefined,
    band: of(LostPhoneBand),
    failure: of(FailureMessage),
    list: of(PrivacyIncidentsScreen),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  grants.permissions = [READ, WRITE];
  reads.listPrivacyIncidents.mockResolvedValue({ ok: true, data: { items: [], nextCursor: null } });
});

describe('the register opened for a lost phone', () => {
  it('names the phone and the companies it still waits in, the first of them open', async () => {
    reads.getIncidentPhone.mockResolvedValue(
      phone([
        { entityId: 1, incidentId: made },
        { entityId: 2, incidentId: null },
        { entityId: 3, incidentId: null },
      ]),
    );
    const { button, band, list } = await open({ phone: phoneId });
    const companies = [
      { id: 2, name: 'Shakti Motor Pumps' },
      { id: 3, name: 'Agro Solar Hub' },
    ];
    expect(button?.type).toBe(RecordIncident);
    expect(button?.props).toMatchObject({
      entityId: 2,
      lost: { companies, phone: { id: phoneId } },
    });
    expect(band).toMatchObject({ companies: ['Shakti Motor Pumps', 'Agro Solar Hub'] });
    expect(list).toMatchObject({ entityId: 2 });
  });

  it.each([
    ['the company asked for has its entry', { company: '1' }, 1],
    ['every company has', {}, 1],
  ])('goes to the entry when %s', async (_when, query, entity) => {
    reads.getIncidentPhone.mockResolvedValue(phone([{ entityId: 1, incidentId: made }]));
    await expect(open({ ...query, phone: phoneId })).rejects.toThrow(
      `to /admin/privacy/incidents/${made}?company=${String(entity)}`,
    );
  });

  it('says why the phone cannot be entered, and still shows the register', async () => {
    reads.getIncidentPhone.mockResolvedValue({ ok: false, error: 'phone_empty_not_asked' });
    const { button, band, failure, list } = await open({ phone: phoneId });
    expect(failure).toBeDefined();
    expect(band).toBeUndefined();
    expect(button?.props.lost).toBeUndefined();
    expect(list).toBeDefined();
  });

  it('is the plain register in a company the phone’s person does not work in', async () => {
    reads.getIncidentPhone.mockResolvedValue(phone([{ entityId: 1, incidentId: null }]));
    const { button, band } = await open({ phone: phoneId, company: '3' });
    expect(button?.props).toMatchObject({ entityId: 3, lost: undefined });
    expect(band).toBeUndefined();
  });

  it('reads no phone for who may only read the register, and offers no entry', async () => {
    grants.permissions = [READ];
    const { button, band, list } = await open({ phone: phoneId });
    expect(reads.getIncidentPhone).not.toHaveBeenCalled();
    expect(button).toBeUndefined();
    expect(band).toBeUndefined();
    expect(list).toBeDefined();
  });

  it('asks nothing of an address that names no phone', async () => {
    for (const query of [{}, { phone: 'x' }]) {
      expect((await open(query)).button?.props.lost).toBeUndefined();
    }
    expect(reads.getIncidentPhone).not.toHaveBeenCalled();
  });
});
