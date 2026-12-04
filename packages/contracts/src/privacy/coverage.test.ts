import { describe, expect, it } from 'vitest';
import { FILE_PURPOSES } from '../api/files';
import {
  PERSON_REFERENCE_COLUMNS,
  PRIVACY_COVERAGE,
  PRIVACY_FILE_COVERAGE,
  PRIVACY_LEFT_OUT_REASONS,
  PRIVACY_OWN_RULES,
  type PrivacySideCoverage,
  unaccountedPersonColumns,
} from './coverage';
import {
  PRIVACY_ERASED_RECORDS,
  PRIVACY_EXPORT_SECTIONS,
  PRIVACY_KEPT_REASONS,
  PRIVACY_KEPT_RECORDS,
} from './index';

/** Every side of every entry, tables and file purposes, with the name it is found by. */
function sides(): { name: string; side: PrivacySideCoverage }[] {
  return [
    ...PRIVACY_COVERAGE.map((e) => ({ name: e.table, customer: e.customer, staff: e.staff })),
    ...PRIVACY_FILE_COVERAGE.map((e) => ({
      name: `file purpose ${e.purpose}`,
      customer: e.customer,
      staff: e.staff,
    })),
  ].flatMap(({ name, customer, staff }) =>
    [customer, staff].filter((s) => s !== undefined).map((side) => ({ name, side })),
  );
}

describe('PRIVACY_COVERAGE', () => {
  it('names each table once, in name order (public, then app)', () => {
    const names = PRIVACY_COVERAGE.map((e) => e.table);
    expect(new Set(names).size).toBe(names.length);
    const publicNames = names.filter((n) => !n.includes('.'));
    const appNames = names.filter((n) => n.startsWith('app.'));
    expect(names).toEqual([...publicNames, ...appNames]);
    expect(publicNames).toEqual([...publicNames].sort());
    expect(appNames).toEqual([...appNames].sort());
  });

  it('gives every entry a side, or says what a table with none holds', () => {
    for (const entry of PRIVACY_COVERAGE) {
      const hasSide =
        entry.customer !== undefined || entry.staff !== undefined || entry.thirdParty !== undefined;
      expect(hasSide || (entry.holds ?? '').length > 0, entry.table).toBe(true);
    }
  });

  it('names a reason for every column it lets pass', () => {
    for (const entry of PRIVACY_COVERAGE) {
      for (const [column, why] of Object.entries(entry.checked ?? {})) {
        expect(why.trim().length, `${entry.table}.${column}`).toBeGreaterThan(5);
      }
    }
  });

  it('uses only the answer’s records and reasons, and the copy’s parts', () => {
    for (const { name, side } of sides()) {
      if (side.fate === 'kept') {
        expect(PRIVACY_KEPT_RECORDS, name).toContain(side.record);
        expect(PRIVACY_KEPT_REASONS, name).toContain(side.reason);
        if (side.withoutScheme !== undefined) {
          expect(side.reason, name).toBe('government_records');
          expect(PRIVACY_KEPT_REASONS, name).toContain(side.withoutScheme);
        }
      }
      if (side.fate === 'erased' && side.record !== null) {
        expect(PRIVACY_ERASED_RECORDS, name).toContain(side.record);
      }
      if (side.fate === 'ownRule')
        expect(Object.keys(PRIVACY_OWN_RULES), name).toContain(side.rule);
      if ('part' in side.copy) expect(PRIVACY_EXPORT_SECTIONS, name).toContain(side.copy.part);
      else expect(PRIVACY_LEFT_OUT_REASONS, name).toContain(side.copy.leftOut);
    }
  });

  it('lists every part of the copy and every kept reason for some table', () => {
    const parts = new Set(
      sides().flatMap(({ side }) => ('part' in side.copy ? [side.copy.part] : [])),
    );
    expect([...PRIVACY_EXPORT_SECTIONS].filter((p) => !parts.has(p))).toEqual([]);
    const reasons = new Set(
      sides().flatMap(({ side }) => (side.fate === 'kept' ? [side.reason] : [])),
    );
    // `handover_proof` names the signatures; `job_costs` the costs; all are used.
    expect([...PRIVACY_KEPT_REASONS].filter((r) => !reasons.has(r))).toEqual([]);
  });

  it('erases the staff side of nothing', () => {
    for (const entry of PRIVACY_COVERAGE) {
      expect(entry.staff?.fate, entry.table).not.toBe('erased');
      expect(entry.staff?.fate, entry.table).not.toBe('anonymised');
    }
  });
});

describe('PRIVACY_FILE_COVERAGE', () => {
  it('names each file purpose once, in the order of FILE_PURPOSES', () => {
    expect(PRIVACY_FILE_COVERAGE.map((e) => e.purpose)).toEqual([...FILE_PURPOSES]);
  });

  it('gives every purpose a side, or says what its files hold', () => {
    for (const entry of PRIVACY_FILE_COVERAGE) {
      const hasSide = entry.customer !== undefined || entry.staff !== undefined;
      expect(hasSide || (entry.holds ?? '').length > 0, entry.purpose).toBe(true);
    }
  });
});

describe('unaccountedPersonColumns', () => {
  it('names a reference to an undeclared side, and a person’s data in a table with no side', () => {
    expect(
      unaccountedPersonColumns({ table: 'x', holds: 'test' }, [
        'id',
        'name',
        'phone',
        'created_by',
      ]),
    ).toEqual(['name', 'phone']);
    expect(
      unaccountedPersonColumns(
        { table: 'x', staff: { fate: 'byPurpose', copy: { leftOut: 'sign_in' } } },
        ['employee_id', 'account_id', 'driver_name'],
      ),
    ).toEqual(['account_id']);
    expect(
      unaccountedPersonColumns({ table: 'x', holds: 'test', checked: { name: 'a product' } }, [
        'name',
        'captured_lat',
        'body_masked',
        'transcript',
        'contact_phone',
      ]),
    ).toEqual(['captured_lat', 'body_masked', 'transcript', 'contact_phone']);
  });

  it('names a person’s column on a table with a side that no fate names (review 2)', () => {
    const contacts = {
      table: 'x',
      customer: {
        fate: 'erased',
        erase: ['name', 'notes'],
        record: 'people',
        copy: { part: 'people' },
      },
    } as const;
    expect(unaccountedPersonColumns(contacts, ['id', 'name', 'alt_phone', 'owner_email'])).toEqual([
      'alt_phone',
      'owner_email',
    ]);
    const kept = {
      table: 'x',
      staff: {
        fate: 'kept',
        record: 'attendance',
        reason: 'staff_records',
        copy: { part: 'attendance' },
      },
      keeps: { lat: 'where the check-in was made, kept with it' },
    } as const;
    expect(
      unaccountedPersonColumns(kept, [
        'lat',
        'customer_phone',
        'mobile_no',
        'aadhaar_last4',
        'dob',
      ]),
    ).toEqual(['customer_phone', 'mobile_no', 'aadhaar_last4', 'dob']);
    // Rows erased whole, or left to a rule, take every column with them.
    const gone = {
      table: 'x',
      customer: { fate: 'erased', erase: 'rows', record: null, copy: { leftOut: 'internal_note' } },
    } as const;
    expect(unaccountedPersonColumns(gone, ['name', 'body_text'])).toEqual([]);
  });

  it('counts as a person reference only an id column, and the employee as staff', () => {
    expect(Object.keys(PERSON_REFERENCE_COLUMNS).filter((c) => !c.endsWith('_id'))).toEqual([]);
    expect(PERSON_REFERENCE_COLUMNS.employee_id).toBe('staff');
    expect(PERSON_REFERENCE_COLUMNS.account_id).toBe('customer');
  });
});
