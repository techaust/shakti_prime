import { describe, expect, it } from 'vitest';
import { UpdateAccountInput } from '../commands/crm/customer';
import { EntityGstinSchema } from '../commands/org/update-entity';
import { VendorImportRowInput } from '../procurement/vendors';
import { gstinCheckCharacter, gstinChecks } from './gstin';

// Made up, each with the check character its own fourteen give.
const RIGHT = ['08ABCDE1234F1Z0', '24AAAAA0000A1Z8', '27ABCDE1234F1Z0'];
const id = '01990000-0000-7000-8000-000000000001';

describe('the check character of a GSTIN', () => {
  it('is worked out from the fourteen before it', () => {
    for (const gstin of RIGHT) {
      expect(gstinCheckCharacter(gstin.slice(0, 14)), gstin).toBe(gstin.charAt(14));
      expect(gstinChecks(gstin), gstin).toBe(true);
    }
  });

  it('is wrong after any one character is mistyped', () => {
    const gstin = '08ABCDE1234F1Z0';
    for (let at = 0; at < gstin.length; at += 1) {
      for (const other of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        if (other === gstin.charAt(at)) continue;
        const typed = `${gstin.slice(0, at)}${other}${gstin.slice(at + 1)}`;
        expect(gstinChecks(typed), typed).toBe(false);
      }
    }
  });

  it('is asked of a company, a customer, a vendor and a row of a vendor list alike', () => {
    const seen = { name: 'Balaji Farm', type: 'farm', gstin: null, billingStateCode: null };
    const taken = (gstin: string) => [
      EntityGstinSchema.safeParse(gstin),
      UpdateAccountInput.safeParse({ entityId: 1, accountId: id, gstin, seen }),
      VendorImportRowInput.safeParse({ vendor: { name: 'Balaji Pipes', gstin, address: {} } }),
    ];
    for (const gstin of RIGHT) {
      expect(
        taken(` ${gstin.toLowerCase()} `).map((r) => r.success),
        gstin,
      ).toEqual([true, true, true]);
    }
    for (const wrong of ['08ABCDE1234F1Z5', '08ABCDE1234F1Z', '99ABCDE1234F1ZP', 'gstin']) {
      for (const result of taken(wrong)) {
        expect(result.success, wrong).toBe(false);
        expect(result.error?.issues[0]?.message, wrong).toBe('gstin_invalid');
      }
    }
  });
});
