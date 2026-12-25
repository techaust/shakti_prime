import { RECORD_KINDS, STAFF_ROLE_KEYS } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { askedRecord, opensRecord, RECORD_PAGES, recordAddress } from './record-place';

const ID = '01990000-0000-7000-8000-000000000001';
const bos = join(dirname(fileURLToPath(import.meta.url)), '..', 'app', '(bos)');

/** The address of every page whose folder takes a value, as `/orders/[entityId]/[orderId]`. */
function valuePages(dir = bos): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return valuePages(path);
    const page = `/${relative(bos, dir).split(sep).join('/')}`;
    return name === 'page.tsx' && page.includes('[') ? [page] : [];
  });
}

/** Pages that take a value but open no record of one company. */
const NO_RECORD = [
  // An assistant is the group's: its page has a box for the company its settings are of.
  '/admin/agents/[agent]',
  '/admin/roles/[roleKey]',
  // A person may work in several companies, and is found in each of theirs being viewed.
  '/admin/users/[id]',
  '/hr/phones/[id]',
  // The company itself, and one of the messages every company sends.
  '/settings/companies/[id]',
  '/settings/whatsapp-templates/[message]',
  '/hr/salary-sheets/[month]',
  '/inventory/reports/[report]',
  '/reports/[report]',
  // A pipeline, by its key, is a setting; one of a company out of view is not found.
  '/settings/pipelines/[key]/edit',
  // An item is the group's; its card opens in the company chosen (`addressAfterSwitch()`).
  '/inventory/stock/[entityId]/[itemId]',
  // Two records that may be one; in another company the list of its pairs opens in its place.
  '/duplicates/[entityId]/[candidateId]',
  // Items and kits are the group's: their pages open in every company.
  ...['/catalogue', '/price-master'].flatMap((base) =>
    ['items', 'kits'].flatMap((kind) => [`${base}/${kind}/[id]`, `${base}/${kind}/[id]/edit`]),
  ),
  // A vendor is the group's: its page opens in every company, with that company's orders.
  '/procurement/vendors/[id]',
];

describe('the pages of one record', () => {
  it('are all known, so changing company on any of them can say whose it is (F22)', () => {
    const pages = valuePages().filter((page) => !NO_RECORD.includes(page));
    expect(pages.length).toBeGreaterThan(20);
    const unknown = pages.filter(
      (page) =>
        askedRecord(
          page
            .replace('[entityId]', '2')
            .replace('[kind]', 'check-in')
            .replaceAll(/\[[a-zA-Z]+\]/g, ID),
          '',
        )?.id !== ID,
    );
    expect(unknown).toEqual([]);
  });

  it('cover every kind, each with its sentence', () => {
    expect([...new Set(RECORD_PAGES.map((page) => page.kind))].sort()).toEqual([...RECORD_KINDS]);
    expect(Object.keys(en.recordPlace.title).sort()).toEqual([...RECORD_KINDS]);
  });
});

describe('askedRecord', () => {
  it('reads the kind and the id, and names the list of that kind', () => {
    expect(askedRecord(`/orders/2/${ID}`, '')).toMatchObject({
      kind: 'order',
      id: ID,
      list: { screen: 'orders', href: '/orders' },
    });
    expect(askedRecord(`/procurement/orders/${ID}/receive`, '')).toMatchObject({
      kind: 'purchaseOrder',
      list: { href: '/procurement/orders' },
    });
    expect(askedRecord(`/admin/privacy/incidents/${ID}`, '')?.kind).toBe('privacyIncident');
    expect(askedRecord('/quotes/new', `lead=${ID}`)).toMatchObject({ kind: 'lead', id: ID });
    expect(askedRecord('/orders/new', `dealer=${ID}`)?.kind).toBe('customer');
  });

  it('is undefined for a list, a page with no id, or an id that is none', () => {
    for (const [path, search] of [
      ['/orders', ''],
      ['/orders/2/not-an-id', ''],
      ['/orders/two/' + ID, ''],
      ['/projects', `owner=${ID}`],
      ['/quotes/new', ''],
      ['/home', ''],
    ] as const) {
      expect(askedRecord(path, search), path).toBeUndefined();
    }
  });
});

describe('opensRecord', () => {
  it('asks for the grants of the page, one of a choice of them, and those of its step', () => {
    const roles = (path: string, search = '') => {
      const asked = askedRecord(path, search);
      if (asked === undefined) throw new Error(path);
      return STAFF_ROLE_KEYS.filter((role) => opensRecord(grantsForRole(role), asked));
    };
    expect(roles(`/orders/1/${ID}`)).not.toContain('hr_admin');
    expect(roles(`/admin/agents/runs/${ID}`)).toEqual(['executive']);
    expect(roles(`/projects/1/${ID}`)).not.toContain('tele_caller_cc');
    // The forms, by the grant that makes a quote or an order and not by the one that reads the list.
    for (const [form, grant] of [
      [roles('/quotes/new', `lead=${ID}`), 'sales.quote.create'],
      [roles('/orders/new', `dealer=${ID}`), 'sales.order.create'],
    ] as const) {
      expect(form.length).toBeGreaterThan(0);
      expect(form).toEqual(
        STAFF_ROLE_KEYS.filter((role) => grantsForRole(role).some((g) => g.key === grant)),
      );
    }
    const sheet = roles(`/inventory/counts/${ID}/review`);
    expect(sheet).toContain('inventory_manager');
    expect(sheet).not.toContain('tele_caller_cc');
  });
});

describe('recordAddress', () => {
  it('names the company of the record, once', () => {
    expect(recordAddress(`/orders/2/${ID}`, '', 2)).toBe(`/orders/2/${ID}`);
    expect(recordAddress(`/orders/2/${ID}`, 'tab=stock', 2)).toBe(`/orders/2/${ID}?tab=stock`);
    expect(recordAddress(`/projects/schedule/2/${ID}`, '', 2)).toBe(`/projects/schedule/2/${ID}`);
    expect(recordAddress(`/inventory/serials/${ID}`, 'company=1', 3)).toBe(
      `/inventory/serials/${ID}?company=3`,
    );
    expect(recordAddress('/quotes/new', `lead=${ID}`, 2)).toBe(`/quotes/new?lead=${ID}&company=2`);
  });
});
