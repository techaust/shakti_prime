import { hasGrant, IMPLEMENTED_IMPORT_KINDS, type PermissionGrant } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { addedScreen } from './import-added';

const holding = (grants: PermissionGrant[]) => (key: PermissionGrant['key'], scope: 'own') =>
  hasGrant(grants, key, scope);
const everything = () => true;

describe('where the end of an import leads (P29)', () => {
  it('leads to what each kind added; the PIN code list has no screen', () => {
    expect(
      Object.fromEntries(IMPLEMENTED_IMPORT_KINDS.map((k) => [k, addedScreen(k, 2, everything)])),
    ).toEqual({
      leads: '/leads',
      accounts: '/customers',
      vendors: '/procurement/vendors',
      opening_stock: '/inventory/stock?company=2',
      installed_base: '/customers',
      items: '/catalogue',
      pin_codes: undefined,
    });
  });

  it('leads nobody to a screen they may not open', () => {
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      expect(
        addedScreen(kind, 1, () => false),
        kind,
      ).toBeUndefined();
    }
    const stock = holding([{ key: 'inventory.stock.read', scope: 'entity' }]) as typeof everything;
    expect(addedScreen('vendors', 1, stock)).toBe('/procurement/vendors');
    expect(addedScreen('leads', 1, stock)).toBeUndefined();
    expect(addedScreen('items', 1, stock)).toBeUndefined();
  });
});
