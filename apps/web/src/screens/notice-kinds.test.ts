import {
  NOTICE_TYPES,
  noticeTypesFor,
  PHONE_NOTICE_TYPES,
  STAFF_ROLE_KEYS,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { byGroup, comingKinds, NOTICE_GROUP, reachesFieldApp } from './notice-kinds';

const kindsOf = (role: StaffRoleKey) =>
  noticeTypesFor([{ roleKey: role, grants: grantsForRole(role) }]);

describe('the kinds of notice in groups', () => {
  it('put every kind in one group, in the page’s order, and leave out a group with none', () => {
    const all = byGroup(NOTICE_TYPES.map((type) => ({ type })));
    expect(all.map((g) => g.group)).toEqual(['leads', 'orders', 'stock', 'projects', 'company']);
    expect(all.flatMap((g) => g.rows)).toHaveLength(NOTICE_TYPES.length);
    expect(new Set(Object.keys(NOTICE_GROUP))).toEqual(new Set(NOTICE_TYPES));
    const accounts = byGroup(kindsOf('accounts').map((type) => ({ type })));
    expect(accounts).toEqual([{ group: 'orders', rows: [{ type: 'payments_not_planned' }] }]);
  });
});

describe('what an empty notification centre says will come', () => {
  it('names at most four kinds each role can get, and none for HR', () => {
    const coming = Object.fromEntries(
      STAFF_ROLE_KEYS.map((role) => [role, comingKinds(kindsOf(role))]),
    );
    expect(coming).toEqual({
      executive: ['chief_briefing', 'reorder_drafted', 'eway_bill_lapsing', 'lead_assigned'],
      general_manager: ['chief_briefing', 'first_call_late', 'eway_bill_lapsing', 'lead_assigned'],
      sales_team_lead: ['lead_assigned', 'call_due', 'whatsapp_reply_waiting', 'quote_expiring'],
      tele_caller_cc: ['lead_assigned', 'call_due', 'whatsapp_reply_waiting', 'quote_expiring'],
      tele_caller_lc: ['lead_assigned', 'call_due', 'whatsapp_reply_waiting', 'quote_expiring'],
      store_manager: ['lead_assigned', 'call_due', 'whatsapp_reply_waiting', 'quote_expiring'],
      inventory_manager: ['reorder_drafted', 'eway_bill_lapsing', 'reservation_expiring'],
      project_manager: [
        'eway_bill_lapsing',
        'visit_assigned',
        'project_step_late',
        'material_dispatched',
      ],
      field_engineer: ['visit_assigned', 'project_step_late', 'material_dispatched', 'qc_rejected'],
      accounts: ['payments_not_planned'],
      hr_admin: [],
    });
  });

  it('has something to say whenever a role can get anything', () => {
    for (const role of STAFF_ROLE_KEYS) {
      expect(comingKinds(kindsOf(role)).length > 0, role).toBe(kindsOf(role).length > 0);
    }
  });
});

it('knows which kinds also reach the field app', () => {
  expect(NOTICE_TYPES.filter((type) => reachesFieldApp([type]))).toEqual([...PHONE_NOTICE_TYPES]);
});
