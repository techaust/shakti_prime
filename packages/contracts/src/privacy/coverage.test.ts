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

  it('names a reason for every column it lets pass, under checked or keeps but not both', () => {
    for (const entry of PRIVACY_COVERAGE) {
      for (const [column, why] of [
        ...Object.entries(entry.checked ?? {}),
        ...Object.entries(entry.keeps ?? {}),
      ]) {
        expect(why.trim().length, `${entry.table}.${column}`).toBeGreaterThan(5);
      }
      const both = Object.keys(entry.keeps ?? {}).filter((c) => entry.checked?.[c] !== undefined);
      expect(both, entry.table).toEqual([]);
    }
  });

  it('says every row goes only for rows erased (review 9)', () => {
    const allRows = sides().filter(({ side }) => side.fate === 'erased' && side.allRows === true);
    for (const { name, side } of allRows) {
      expect(side.fate === 'erased' && side.erase, name).toBe('rows');
    }
    // The phones are the one table whose SQL deletes every row about the person.
    expect(allRows.map(({ name }) => name)).toEqual(['contact_phones']);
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
    // `handover_proof` names the signatures; `job_costs` the costs; all are used, but the one an
    // answer gives for a customer that has other people, and the one for a record the handler kept
    // as nothing showed whose it is, neither of which is a table's fate.
    expect([...PRIVACY_KEPT_REASONS].filter((r) => !reasons.has(r))).toEqual([
      'other_people',
      'may_be_others',
    ]);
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

describe('why the copy leaves something out', () => {
  it('never says of a person’s words, spoken or answered again, that they hold nothing personal', () => {
    const why = (name: string) =>
      sides()
        .filter((s) => s.name === name)
        .map(({ side }) => ('leftOut' in side.copy ? side.copy.leftOut : undefined));
    expect(why('file purpose call_recording')).toEqual(['own_words_undecided']);
    expect(why('file purpose call_transcript')).toEqual(['own_words_undecided']);
    expect(why('idempotency_keys')).toEqual(['short_lived_repeat']);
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
      // A file's purpose decides the file, not a column beside it (review 9).
    ).toEqual(['account_id', 'driver_name']);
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
  });

  it('counts rows as covering a column only when every row about the person goes (review 9)', () => {
    const copy = { leftOut: 'internal_note' } as const;
    const columns = ['id', 'name', 'body_text'];
    // Every row about the person deleted, or left to a rule that takes the rows.
    const gone = {
      table: 'x',
      customer: { fate: 'erased', erase: 'rows', allRows: true, record: null, copy },
    } as const;
    expect(unaccountedPersonColumns(gone, columns)).toEqual([]);
    const ruled = { table: 'x', customer: { fate: 'ownRule', rule: 'ask_purge', copy } } as const;
    expect(unaccountedPersonColumns(ruled, columns)).toEqual([]);
    // Only some rows deleted (the notes, the offers not chosen), or deleted only for a customer
    // erased whole, or a file's purpose: each person's column is named until kept or checked.
    const some = {
      table: 'x',
      customer: { fate: 'erased', erase: 'rows', record: null, copy },
    } as const;
    expect(unaccountedPersonColumns(some, columns)).toEqual(['name', 'body_text']);
    expect(
      unaccountedPersonColumns({ ...some, keeps: { name: 'kept with the customer' } }, columns),
    ).toEqual(['body_text']);
    const whole = {
      table: 'x',
      customer: {
        fate: 'kept',
        record: 'documents',
        reason: 'tax_records',
        erasedWhole: 'rows',
        copy,
      },
    } as const;
    expect(unaccountedPersonColumns(whole, columns)).toEqual(['name', 'body_text']);
    const byPurpose = { table: 'x', customer: { fate: 'byPurpose', copy } } as const;
    expect(unaccountedPersonColumns(byPurpose, columns)).toEqual(['name', 'body_text']);
    // A rule that blanks only some columns covers only those.
    const purged = {
      table: 'x',
      customer: { fate: 'ownRule', rule: 'webhook_purge', copy },
    } as const;
    expect(unaccountedPersonColumns(purged, ['payload_json', 'sender_name'])).toEqual([
      'sender_name',
    ]);
  });

  it('counts as a person reference only an id column, and the employee as staff', () => {
    expect(Object.keys(PERSON_REFERENCE_COLUMNS).filter((c) => !c.endsWith('_id'))).toEqual([]);
    expect(PERSON_REFERENCE_COLUMNS.employee_id).toBe('staff');
    expect(PERSON_REFERENCE_COLUMNS.account_id).toBe('customer');
  });
});
