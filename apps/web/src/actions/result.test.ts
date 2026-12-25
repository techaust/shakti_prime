import { DomainError, RejectExpenseClaimInput } from '@shakti/contracts';
import { describe, expect, it, vi } from 'vitest';
import { REFERENCE_LENGTH } from '../reference';
import { actionFailure, toResult } from './result';

describe('action results (review 3)', () => {
  it('answer the data of a body that succeeds', async () => {
    await expect(toResult('x', () => Promise.resolve(7))).resolves.toEqual({ ok: true, data: 7 });
  });

  it('name the catalogue reason of a domain error, else its code', () => {
    expect(
      actionFailure('x', new DomainError('conflict', 'raced', { reason: 'last_executive' })),
    ).toEqual({ ok: false, error: 'last_executive' });
    expect(actionFailure('x', new DomainError('forbidden'))).toEqual({
      ok: false,
      error: 'forbidden',
    });
  });

  it('name the catalogue reason an input schema gives its problem, never any other message', () => {
    const invalid = (message: string) =>
      new DomainError('validation_failed', 'invalid input', {
        issues: [{ path: 'textVersion', message }],
      });
    expect(actionFailure('x', invalid('consent_version_invalid'))).toEqual({
      ok: false,
      error: 'consent_version_invalid',
      field: 'textVersion',
    });
    expect(actionFailure('x', invalid('Invalid string: must match pattern'))).toEqual({
      ok: false,
      error: 'validation_failed',
      field: 'textVersion',
    });
    expect(actionFailure('x', invalid('not_a_catalogue_key'))).toEqual({
      ok: false,
      error: 'validation_failed',
      field: 'textVersion',
    });
  });

  it('ask for the page again when it was opened before what it showed was sent, never for a detail', () => {
    const missing = (path: string) =>
      actionFailure(
        'x',
        new DomainError('validation_failed', 'invalid input', {
          issues: [{ path, message: 'Invalid input: expected object, received undefined' }],
        }),
      );
    for (const path of ['shown', 'shown.mark', 'shownValue', 'seen']) {
      expect(missing(path), path).toEqual({ ok: false, error: 'page_opened_before' });
    }
    expect(missing('shownBy')).toEqual({
      ok: false,
      error: 'validation_failed',
      field: 'shownBy',
    });
    // A claim turned down from such a page names no step.
    const old = RejectExpenseClaimInput.safeParse({
      id: '01990000-0000-7000-8000-00000000c501',
      entityId: 1,
      reason: 'Not ours',
    });
    const [issue] = old.error?.issues ?? [];
    expect([issue?.path, issue?.message]).toEqual([['step'], 'page_opened_before']);
  });

  it('name the clashes a visit or a crew was refused for, and nothing else of the refusal', () => {
    const clash = {
      kind: 'unavailable',
      personId: '01990000-0000-7000-8000-00000000c501',
      slotId: null,
      projectNo: null,
      customerName: null,
      unavailabilityId: null,
      unavailabilityKind: 'leave',
      neededMin: null,
      gapMin: null,
    };
    const refusal = (details: Record<string, unknown>) =>
      actionFailure(
        'x',
        new DomainError('conflict', 'clash', { reason: 'schedule_conflict', ...details }),
      );
    expect(refusal({ conflicts: [clash], inner: 'kept back' })).toEqual({
      ok: false,
      error: 'schedule_conflict',
      conflicts: [clash],
    });
    // Conflicts of another kind, or a clash with anything beside it, are not answered.
    expect(refusal({ conflicts: [{ ...clash, startsAt: '2098-12-02' }] })).toEqual({
      ok: false,
      error: 'schedule_conflict',
    });
    expect(refusal({ conflicts: [] })).toEqual({ ok: false, error: 'schedule_conflict' });
  });

  it('say when a corrected day would start and end, and nothing that is not two times', () => {
    const refusal = (dayTimes: unknown) =>
      actionFailure(
        'x',
        new DomainError('conflict', 'round', {
          reason: 'regularisation_times_backwards',
          dayTimes,
        }),
      );
    const times = { checkInAt: '2026-11-25T09:30:00.000Z', checkOutAt: '2026-11-25T06:30:00.000Z' };
    expect(refusal({ ...times, name: 'kept back' })).toEqual({
      ok: false,
      error: 'regularisation_times_backwards',
      dayTimes: times,
    });
    expect(refusal({ checkInAt: '15:00', checkOutAt: null })).toEqual({
      ok: false,
      error: 'regularisation_times_backwards',
    });
  });

  it('name the movement a receipt could not be taken back for, and nothing else of the refusal', () => {
    const movedOn = {
      item: 'Pump 5 HP',
      unit: 'nos',
      qty: '1.000',
      serialNo: null,
      reason: 'transfer',
      from: 'A1',
      to: 'B2',
      movedAt: '2026-12-24T05:00:00.000Z',
      byHand: true,
    };
    const refusal = (reason: string, over: object) =>
      actionFailure(
        'x',
        new DomainError('conflict', 'moved', {
          reason,
          movedOn: { ...movedOn, ...over },
          inner: 'kept back',
        }),
      );
    const plain = { ok: false, error: 'goods_receipt_moved_on' };
    expect(refusal('goods_receipt_moved_on', {})).toEqual({ ...plain, movedOn });
    // One with anything beside it, or of another refusal, is not answered.
    expect(refusal('goods_receipt_moved_on', { unitCost: '40' })).toEqual(plain);
    expect(refusal('goods_receipt_over_order', {})).toEqual({
      ok: false,
      error: 'goods_receipt_over_order',
    });
  });

  it('carry how many stand in the way when a refusal counted them, and no other detail', () => {
    const e = new DomainError('conflict', '2 people are still in the team', {
      reason: 'team_has_people',
      inTheWay: 2,
      userId: 'someone',
    });
    expect(actionFailure('x', e)).toEqual({ ok: false, error: 'team_has_people', count: 2 });
  });

  it('name the serial number a refusal is about, which the person scanned, and no other detail', () => {
    const e = new DomainError('validation_failed', 'stock count refused', {
      reason: 'stock_count_serial_unknown',
      serialNo: 'KL-0007',
      itemId: 'someone’s',
    });
    expect(actionFailure('x', e)).toEqual({
      ok: false,
      error: 'stock_count_serial_unknown',
      serialNo: 'KL-0007',
    });
  });

  it('carry what changed on a money page, only as the contract words it', () => {
    const refused = (changed: unknown) =>
      actionFailure(
        'x',
        new DomainError('conflict', 'moved', { reason: 'expense_month_changed', changed }),
      );
    const changed = { what: 'claims_paid', claims: 1, total: '5000.50', by: 'Lata Soni' };
    expect(refused(changed)).toEqual({
      ok: false,
      error: 'expense_month_changed',
      moneyChanged: changed,
    });
    for (const other of [{ ...changed, claimId: 'x' }, { what: 'state' }, 'approved', undefined]) {
      expect(refused(other)).toEqual({ ok: false, error: 'expense_month_changed' });
    }
  });

  it('carry who changed a setting and what, when the refusal names it as agreed', () => {
    const changed = {
      by: ['An Executive'],
      self: false,
      things: [{ how: 'added', name: 'Later' }],
    };
    const refusal = (details: object) =>
      actionFailure(
        'x',
        new DomainError('conflict', 'changed', {
          reason: 'dispositions_changed_meanwhile',
          ...details,
        }),
      );
    expect(refusal({ changed })).toEqual({
      ok: false,
      error: 'dispositions_changed_meanwhile',
      changed,
    });
    expect(refusal({ changed: { ...changed, userId: 'someone' } })).not.toHaveProperty('changed');
  });

  it('name the first field of an input problem, and each other field once with its own sentence', () => {
    const e = new DomainError('validation_failed', 'bad', {
      issues: [
        { path: 'contact.phone', message: 'x' },
        { path: 'account.type', message: 'y' },
        { path: 'gstin', message: 'gstin_invalid' },
        { path: 'gstin', message: 'gstin_state_mismatch' },
        { path: 'contact.phone', message: 'z' },
        { path: '', message: 'the whole input' },
      ],
    });
    expect(actionFailure('x', e)).toEqual({
      ok: false,
      error: 'validation_failed',
      field: 'contact.phone',
      others: [
        { field: 'account.type', error: 'validation_failed' },
        { field: 'gstin', error: 'gstin_invalid' },
      ],
    });
    const one = new DomainError('validation_failed', 'bad', {
      issues: [{ path: 'gstin', message: 'gstin_invalid' }],
    });
    expect(actionFailure('x', one)).toEqual({ ok: false, error: 'gstin_invalid', field: 'gstin' });
  });

  it('name the field a domain error names itself, whatever its code', () => {
    for (const code of ['not_found', 'conflict', 'validation_failed', 'forbidden'] as const) {
      const e = new DomainError(code, 'file 0197 is not usable', {
        reason: 'expense_receipt_missing',
        field: 'lines.2.receiptFileId',
      });
      expect(actionFailure('x', e)).toEqual({
        ok: false,
        error: 'expense_receipt_missing',
        field: 'lines.2.receiptFileId',
      });
    }
  });

  it('keep the input problem’s own field when an error names both', () => {
    const e = new DomainError('validation_failed', 'bad', {
      issues: [{ path: 'contact.phone', message: 'x' }],
      field: 'contact',
    });
    expect(actionFailure('x', e).field).toBe('contact.phone');
  });

  it('hand on what changed since the page was read, only of a conflict and only whole', () => {
    const asRead = {
      changed: ['qty'],
      by: { kind: 'person', name: 'Meera' },
      at: '2026-12-24T11:20:00.000Z',
      now: { qty: '60.000' },
    };
    const refused = (code: 'conflict' | 'forbidden', details: Record<string, unknown>) =>
      actionFailure('x', new DomainError(code, 'x', { reason: 'changed_since_read', ...details }));
    expect(refused('conflict', { asRead, unitRate: '88' })).toEqual({
      ok: false,
      error: 'changed_since_read',
      asRead,
    });
    const bare = { ok: false, error: 'changed_since_read' };
    expect(refused('forbidden', { asRead })).toEqual(bare);
    for (const wrong of [
      { ...asRead, cost: '88' },
      { ...asRead, by: { kind: 'system', name: 'system:workers' } },
      { ...asRead, changed: ['rate'] },
      { ...asRead, changed: [] },
      'the rate is 88 now',
    ]) {
      expect(refused('conflict', { asRead: wrong }), JSON.stringify(wrong)).toEqual(bare);
    }
  });

  it('hand on no other detail, and no field that is not a path of the input', () => {
    const itemId = '01970000-0000-7000-8000-000000000001';
    const facts = { reason: 'stock_insufficient', itemId, line: 2, serialNo: 'SN 1', sku: 'A-1' };
    expect(actionFailure('x', new DomainError('conflict', 'short', facts))).toEqual({
      ok: false,
      error: 'stock_insufficient',
    });
    for (const field of [
      itemId,
      `lines.${itemId}`,
      'lines.2.',
      '.lines',
      '2',
      '',
      'the file is gone',
      'lines.2.receiptFileId\n',
      `lines.${'9'.repeat(10)}.amount`,
      'x'.repeat(200),
      7,
      null,
      ['lines'],
    ]) {
      expect(
        actionFailure('x', new DomainError('not_found', 'x', { field })),
        JSON.stringify(field),
      ).toEqual({ ok: false, error: 'not_found' });
    }
  });

  it('never name a field for a failure of ours or of a service', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      for (const code of ['internal', 'integration_unavailable'] as const) {
        const result = actionFailure('x', new DomainError(code, 'x', { field: 'lines.2.amount' }));
        expect(result).not.toHaveProperty('field');
        expect(result.reference).toHaveLength(REFERENCE_LENGTH);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('log an unexpected failure and answer the reference for support, never the message', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const result = actionFailure('x', new Error('connection refused at 10.0.0.1'));
      expect(result.ok).toBe(false);
      expect(result.error).toBe('internal');
      expect(result.reference).toHaveLength(REFERENCE_LENGTH);
      expect(JSON.stringify(result)).not.toContain('10.0.0.1');
    } finally {
      spy.mockRestore();
    }
  });
});
