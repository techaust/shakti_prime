import {
  AUTH_AUDIT_EVENTS,
  AuditQueryInput,
  ContrastSchema,
  EVENT_TYPES,
  SavedViewScreenSchema,
  SegmentSchema,
} from '@shakti/contracts';
import { AUTH_EVENT_FIELDS, commands } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import {
  ACTION_FILTERS,
  actionKey,
  activityAsked,
  auditChanges,
  auditWindow,
  CONFIRM_METHODS,
  defaultWindow,
  eventNameKey,
  isNamedField,
  NAMED_FIELDS,
  SIGN_IN_DETAILS,
} from './audit';
import { istToday } from './ist';
import { wordsOf } from './words';

describe('what the Activity log’s address asks for', () => {
  const now = new Date('2026-12-24T06:00:00.000Z');
  const week = { from: '2026-12-18', to: '2026-12-24' };

  it('opens on the last seven days, and keeps dates that make a window', () => {
    expect(activityAsked({}, now).dates).toEqual(week);
    const own = activityAsked({ from: '2026-11-01', to: '2026-11-30' }, now);
    expect(own.dates).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(own.asked.to).toBe('2026-12-01T00:00:00+05:30');
  });

  it('falls back to the last seven days for dates that make none', () => {
    for (const [from, to] of [
      ['2026-12-10', '2026-12-01'],
      ['2026-01-01', '2026-12-01'],
      ['yesterday', '2026-12-01'],
    ]) {
      expect(activityAsked({ from, to }, now).dates).toEqual(week);
    }
    expect(activityAsked({ from: '2026-12-01' }, now).dates).toEqual(week);
  });

  it('narrows by a result and an action there are, and by nothing else', () => {
    const asked = activityAsked({ result: 'denied', action: 'crm.lead.create' }, now).asked;
    expect(asked).toMatchObject({ outcome: 'denied', command: 'crm.lead.create' });
    const odd = activityAsked({ result: 'any', action: 'toString' }, now).asked;
    expect(odd).not.toHaveProperty('outcome');
    expect(odd).not.toHaveProperty('command');
  });
});

describe('the Activity log window', () => {
  it('opens on the last seven days in India, today included', () => {
    // 20:00 UTC on the 27th is already the 28th in India.
    const now = new Date('2026-09-27T20:00:00Z');
    expect(istToday(now)).toBe('2026-09-28');
    expect(defaultWindow(now)).toEqual({ from: '2026-09-22', to: '2026-09-28' });
  });

  it('runs from the start of the first day to the end of the last, India time', () => {
    const window = auditWindow('2026-09-22', '2026-09-28');
    expect(window).toEqual({
      ok: true,
      from: '2026-09-22T00:00:00+05:30',
      to: '2026-09-29T00:00:00+05:30',
    });
    if (window.ok) {
      expect(AuditQueryInput.safeParse({ from: window.from, to: window.to }).success).toBe(true);
    }
    expect(auditWindow('2026-09-28', '2026-09-28')).toMatchObject({ ok: true });
  });

  it('allows 93 days and no more, which the reader also accepts', () => {
    const longest = auditWindow('2026-01-01', '2026-04-03');
    expect(longest).toMatchObject({ ok: true });
    if (longest.ok) {
      expect(AuditQueryInput.safeParse({ from: longest.from, to: longest.to }).success).toBe(true);
    }
    expect(auditWindow('2026-01-01', '2026-04-04')).toEqual({
      ok: false,
      problem: 'windowTooLong',
    });
  });

  it('names the problem with a backwards or missing date', () => {
    expect(auditWindow('2026-09-28', '2026-09-27')).toEqual({
      ok: false,
      problem: 'windowBackwards',
    });
    expect(auditWindow(undefined, '2026-09-27')).toEqual({ ok: false, problem: 'dateMissing' });
    expect(auditWindow('', '2026-09-27')).toEqual({ ok: false, problem: 'dateMissing' });
  });
});

describe('recorded actions', () => {
  it('have a name on screen, and one without a name yet reads as another change', () => {
    expect(actionKey('crm.lead.create')).toBe('leadCreate');
    expect(actionKey('auth.sign_in')).toBe('signIn');
    expect(actionKey('inventory.stock.move')).toBe('other');
    expect(ACTION_FILTERS.map((a) => a.command)).toContain('admin.user.two_factor.reset');
  });
});

describe('every recorded action and event has a name', () => {
  const actions: Readonly<Record<string, string>> = en.activity.actions;
  const events: Readonly<Record<string, string>> = en.activity.events;

  it('names every command in the registry and every sign-in and account event', () => {
    const recorded = [...Object.keys(commands), ...AUTH_AUDIT_EVENTS];
    expect(recorded.length).toBeGreaterThan(30);
    expect(recorded.filter((command) => actionKey(command) === 'other')).toEqual([]);
    for (const command of recorded) expect(actions[actionKey(command)], command).toBeTruthy();
  });

  it('says of the night’s turn at who left what is true of a sign-in it only marks as left too', () => {
    expect(actions[actionKey('hr.sign_in.close_left')]).toBe('Sign-in marked as left');
  });

  it('has a label for every name it gives, and no label it does not use', () => {
    const keys = new Set([...ACTION_FILTERS.map((a) => a.key), 'other']);
    expect(Object.keys(actions).sort()).toEqual([...keys].sort());
  });

  it('names every event type of the catalogue, and reads an unknown one in plain words', () => {
    const keys = EVENT_TYPES.map((type) => eventNameKey(type));
    expect(keys.filter((key) => key === undefined)).toEqual([]);
    expect(new Set(keys).size).toBe(EVENT_TYPES.length);
    expect(Object.keys(events).sort()).toEqual([...keys].sort());
    // A type no slice emits (H1 made inventory.stock.moved, the example before, a real one).
    expect(eventNameKey('inventory.nothing.happened')).toBeUndefined();
  });
});

describe('what changed', () => {
  it('lists named fields in plain values and leaves ids out', () => {
    const rows = auditChanges(
      { status: 'active' },
      { status: 'suspended', revokedSessions: 2, userId: 'x' },
    );
    expect(rows).toEqual([
      {
        field: 'status',
        label: '',
        before: { kind: 'userStatus', value: 'active' },
        after: { kind: 'userStatus', value: 'suspended' },
      },
      {
        field: 'revokedSessions',
        label: '',
        before: { kind: 'empty' },
        after: { kind: 'number', value: 2 },
      },
    ]);
  });

  it('names the items of a purchase order whose quantity or rate changed, never the rate', () => {
    expect(
      auditChanges(
        { poQuantities: [{ itemId: 'x', sku: 'CB-4', qty: 10 }] },
        {
          poQuantities: [
            { itemId: 'x', sku: 'CB-4', qty: 60 },
            { itemId: 'y', sku: 'PM-5', qty: 2.5 },
          ],
          poRatesChanged: [{ itemId: 'x', sku: 'CB-4' }],
        },
      ),
    ).toEqual([
      {
        field: 'poQuantities',
        label: '',
        before: { kind: 'text', text: 'CB-4: 10' },
        after: { kind: 'text', text: 'CB-4: 60, PM-5: 2.5' },
      },
      {
        field: 'poRatesChanged',
        label: '',
        before: { kind: 'empty' },
        after: { kind: 'text', text: 'CB-4' },
      },
    ]);
  });

  it('reads roles, prices, times and a recorded consent', () => {
    const rows = auditChanges(
      {
        entityRoles: [
          { entityId: 1, roleId: 'r', roleKey: 'accounts', teamId: null, teamName: null },
        ],
        price: '100.00',
      },
      {
        entityRoles: [
          { entityId: 2, roleId: 's', roleKey: 'tele_caller_cc', teamId: 't', teamName: 'North' },
        ],
        price: '24750.00',
        revokedAt: '2026-09-27T10:00:00.000Z',
        consent: null,
        existingAccount: true,
      },
    );
    expect(rows.map((r) => [r.field, r.before, r.after])).toEqual([
      [
        'entityRoles',
        { kind: 'roles', roles: [{ entityId: 1, roleKey: 'accounts', team: null }] },
        { kind: 'roles', roles: [{ entityId: 2, roleKey: 'tele_caller_cc', team: 'North' }] },
      ],
      ['price', { kind: 'money', amount: '100.00' }, { kind: 'money', amount: '24750.00' }],
      ['revokedAt', { kind: 'empty' }, { kind: 'time', iso: '2026-09-27T10:00:00.000Z' }],
      ['existingAccount', { kind: 'empty' }, { kind: 'yesNo', value: true }],
      ['consent', { kind: 'empty' }, { kind: 'yesNo', value: false }],
    ]);
  });

  it('says which feature was switched, not only that one was', () => {
    const rows = auditChanges(
      { feature: 'calls.click_to_dial', enabled: true },
      { feature: 'calls.click_to_dial', enabled: false },
    );
    const feature = { kind: 'code', group: 'feature', value: 'calls.click_to_dial' };
    expect(rows.map((r) => [r.field, r.before, r.after])).toEqual([
      ['feature', feature, feature],
      ['enabled', { kind: 'yesNo', value: true }, { kind: 'yesNo', value: false }],
    ]);
    expect(en.activity.values.feature.clickToDial).toBe('Calling from the screen');
  });

  it("reads a voice session's spend, kept in paise, as rupees", () => {
    const rows = auditChanges(null, { minutes: 4, costPaise: 1250 });
    expect(rows.map((r) => [r.field, r.after])).toEqual([
      ['minutes', { kind: 'number', value: 4 }],
      ['costPaise', { kind: 'money', amount: '12.50' }],
    ]);
    expect(auditChanges(null, { costPaise: 7 })[0]?.after).toEqual({
      kind: 'money',
      amount: '0.07',
    });
  });

  it('lists anything else under its name in plain words, one plain value per line', () => {
    const rows = auditChanges(null, {
      scriptVersion: 'v2',
      site: { village: 'Chomu', siteId: 'x', pin: null },
      tags: ['new', 'hot'],
    });
    expect(rows).toEqual([
      {
        field: undefined,
        label: 'Script version',
        before: { kind: 'empty' },
        after: { kind: 'text', text: 'v2' },
      },
      {
        field: undefined,
        label: 'Site: Village',
        before: { kind: 'empty' },
        after: { kind: 'text', text: 'Chomu' },
      },
      {
        field: undefined,
        label: 'Tags',
        before: { kind: 'empty' },
        after: { kind: 'text', text: 'new, hot' },
      },
    ]);
  });

  it('writes a field name in plain words', () => {
    expect(wordsOf('textVersion')).toBe('Text version');
    expect(wordsOf('sign_in')).toBe('Sign in');
  });

  it('names every field a command or a sign-in event records, and nothing else', () => {
    // Each command lists the fields its `ctx.audit()` calls record (`auditFields`, which the
    // runner holds it to in the domain suites), and each auth event its allow-list; so a new
    // audited field without a name here fails this test the day it is added.
    const recorded = [
      ...new Set([
        ...Object.values(commands).flatMap((command) => command.auditFields),
        ...Object.values(AUTH_EVENT_FIELDS).flat(),
      ]),
    ];
    expect(recorded.length).toBeGreaterThan(50);
    expect(recorded.filter((key) => !isNamedField(key))).toEqual([]);
    expect(NAMED_FIELDS.filter((key) => !recorded.includes(key))).toEqual([]);
    const rows = auditChanges(null, Object.fromEntries(recorded.map((key) => [key, 'x'])));
    expect(rows.filter((r) => r.field === undefined)).toEqual([]);
    // Every one is shown, including a named field that ends like an id (the UPI ID).
    expect(rows.map((r) => r.field).sort()).toEqual([...recorded].sort());
  });

  it('reads the contrast, a role, a saved view’s list and its settings, never raw data', () => {
    const rows = auditChanges(
      { contrast: 'standard', screen: 'leads', settings: null },
      {
        contrast: 'high',
        bosRole: 'general_manager',
        screen: 'leads',
        settings: {
          columns: { hidden: ['phone', 'village'] },
          sort: { columnId: 'name', direction: 'asc' },
          filters: { stage: 'new' },
          density: 'compact',
        },
      },
    );
    expect(rows.map((r) => [r.field, r.before, r.after])).toEqual([
      ['bosRole', { kind: 'empty' }, { kind: 'role', value: 'general_manager' }],
      ['contrast', { kind: 'contrast', value: 'standard' }, { kind: 'contrast', value: 'high' }],
      [
        'screen',
        { kind: 'code', group: 'screen', value: 'leads' },
        { kind: 'code', group: 'screen', value: 'leads' },
      ],
      [
        'settings',
        { kind: 'empty' },
        { kind: 'viewSettings', hidden: 2, filters: 1, sorted: true, density: 'compact' },
      ],
    ]);
  });

  it('has a label for every named field, and no label for a field it does not name', () => {
    const labels: Readonly<Record<string, string>> = en.activity.fields;
    expect(Object.keys(labels).sort()).toEqual([...NAMED_FIELDS].sort());
  });

  it('has words for every coded value it reads from its own catalogue', () => {
    const values = en.activity.values;
    expect(Object.keys(values.signInDetail).sort()).toEqual([...SIGN_IN_DETAILS].sort());
    expect(Object.keys(values.method).sort()).toEqual([...CONFIRM_METHODS].sort());
    expect(Object.keys(values.segment).sort()).toEqual([...SegmentSchema.options].sort());
    expect(Object.keys(values.contrast).sort()).toEqual([...ContrastSchema.options].sort());
    expect(Object.keys(values.screen).sort()).toEqual([...SavedViewScreenSchema.options].sort());
  });

  it('names the parts of a bank account that changed, and never a figure (D8)', () => {
    expect(
      auditChanges(
        { bankRecorded: true },
        { bankRecorded: true, bankParts: ['ifsc', 'branch'] },
      ).map((r) => [r.field, r.before, r.after]),
    ).toEqual([
      ['bankRecorded', { kind: 'yesNo', value: true }, { kind: 'yesNo', value: true }],
      [
        'bankParts',
        { kind: 'empty' },
        { kind: 'codes', group: 'bankPart', values: ['ifsc', 'branch'] },
      ],
    ]);
  });

  it('reads lead moves, tax rates and import runs as values, not raw data', () => {
    const lead = auditChanges(
      { state: 'open', stageId: 's1', lockedUntil: null },
      { state: 'lost', stageId: 's2', lostReason: 'price_too_high', handover: false },
    );
    expect(lead.map((r) => [r.field, r.before, r.after])).toEqual([
      [
        'state',
        { kind: 'code', group: 'state', value: 'open' },
        { kind: 'code', group: 'state', value: 'lost' },
      ],
      ['lockedUntil', { kind: 'empty' }, { kind: 'empty' }],
      ['handover', { kind: 'empty' }, { kind: 'yesNo', value: false }],
      [
        'lostReason',
        { kind: 'empty' },
        { kind: 'code', group: 'lostReason', value: 'price_too_high' },
      ],
    ]);

    const rate = auditChanges(null, {
      id: 'r1',
      hsn: '8413',
      ratePct: '12.00',
      effectiveFrom: '2026-10-01',
      lastDay: '2027-03-31',
      closedRateId: 'r0',
    });
    expect(rate.map((r) => [r.field, r.after])).toEqual([
      ['hsn', { kind: 'text', text: '8413' }],
      ['ratePct', { kind: 'percent', value: '12.00' }],
      ['effectiveFrom', { kind: 'date', iso: '2026-10-01' }],
      // The last day itself, as it was typed: never the first day without the rate.
      ['lastDay', { kind: 'date', iso: '2027-03-31' }],
    ]);

    const mapped = auditChanges(
      { state: 'uploaded', templateId: null, mapping: null },
      {
        state: 'mapped',
        templateId: 't1',
        mapping: { columns: { phone: 'Mobile', contactName: '' }, defaults: { siteType: 'farm' } },
      },
    );
    expect(mapped.find((r) => r.field === 'mapping')?.after).toEqual({
      kind: 'mapping',
      columns: [{ field: 'phone', column: 'Mobile' }],
      defaults: [{ field: 'siteType', value: 'farm' }],
    });
  });

  it('reads a state through the catalogue of the kind of record the row changed', () => {
    const groupOf = (aggregateType: string | null) =>
      auditChanges({ state: 'open' }, { state: 'dismissed' }, aggregateType)[0]?.after;
    expect(groupOf('duplicate_candidate')).toEqual({
      kind: 'code',
      group: 'duplicateState',
      value: 'dismissed',
    });
    expect(groupOf('agent_action')).toEqual({
      kind: 'code',
      group: 'agentActionState',
      value: 'dismissed',
    });
    for (const [kind, group] of [
      ['opportunity', 'leadState'],
      ['task', 'taskState'],
      ['import_job', 'importState'],
      ['quote', 'quoteState'],
      ['sales_order', 'orderState'],
    ] as const) {
      expect(groupOf(kind)).toMatchObject({ group });
    }
    // A kind with no catalogue of its own, or none recorded, reads the state by value alone.
    expect(groupOf('inbox_item')).toMatchObject({ group: 'state' });
    expect(groupOf(null)).toMatchObject({ group: 'state' });
  });
});
