import { createTranslator } from 'next-intl';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

// What each question names before one press changes much. The dialogs are drawn in the browser
// only, so their journeys open them (reconciliation, tally, hr, attendance and expenses).
const tally = createTranslator({ locale: 'en', messages: en, namespace: 'tallyWork' });
const holidays = createTranslator({ locale: 'en', messages: en, namespace: 'hr.holidays' });
const offices = createTranslator({
  locale: 'en',
  messages: en,
  namespace: 'hr.attendance.offices',
});

const record = { record: 'Receipt RCT/9111', amount: '₹13,945.00' };

describe('the questions before a step', () => {
  it('Match names the record, the order and what follows', () => {
    const intro = { ...record, party: 'Sambhar', order: 'SS/SO/9121', customer: 'Sambhar Solar' };
    expect(tally('match.detail', { ...intro, hasParty: 'yes' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 from Sambhar is then matched to order SS/SO/9121 of Sambhar Solar.',
    );
    expect(tally('match.detail', { ...intro, hasParty: 'no' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 is then matched to order SS/SO/9121 of Sambhar Solar.',
    );
    expect(tally('match.effect', { type: 'receipt' })).toContain('pays what is owed');
    expect(tally('match.effect', { type: 'credit_note' })).toContain('lowers what is owed');
    expect(tally('match.effect', { type: 'sales' })).toContain('marked invoiced');
  });

  it('Undo names the payment, the order and what is taken back', () => {
    const intro = { ...record, party: 'Sambhar', hasParty: 'yes', order: 'SS/SO/9121' };
    expect(tally('undo.detail', { ...intro, hasOrder: 'yes' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 from Sambhar is matched to order SS/SO/9121.',
    );
    expect(tally('undo.detail', { ...intro, hasOrder: 'no' })).toBe(
      "Receipt RCT/9111 of ₹13,945.00 from Sambhar is matched to an order you can't see.",
    );
    expect(tally('undo.effect', { type: 'receipt', applied: '₹13,945.00' })).toBe(
      'Undoing it takes the ₹13,945.00 it paid back off the order, so that is owed again. The record then waits to be matched again.',
    );
  });

  it('Remove a holiday and Archive an office say whose days change', () => {
    const day = { name: 'Diwali', date: '08-11-2026' };
    expect(
      holidays('removeDialog.intro', { ...day, who: 'company', company: 'Agro Solar Hub' }),
    ).toBe('Diwali on 08-11-2026 is a day off for everyone in Agro Solar Hub.');
    expect(holidays('removeDialog.intro', { ...day, who: 'group', company: '' })).toBe(
      'Diwali on 08-11-2026 is a day off for everyone in all companies.',
    );
    expect(offices('archiveDialog.intro', { name: 'Chomu', company: 'Agro Solar Hub' })).toBe(
      'Check-ins of the people of Agro Solar Hub are no longer measured from Chomu.',
    );
    expect(offices('archiveDialog.title', { kind: 'hub' })).toBe('Archive this hub');
  });

  it('Remove a holiday says whose day off stays, when another holiday is on that day', () => {
    expect(holidays('removeDialog.groupStays')).toBe(
      'The whole group has a holiday on that day too, so it stays a day off for them.',
    );
    expect(holidays('removeDialog.companiesStay', { companies: 'RCREF' })).toBe(
      "It stays a day off in RCREF, where it is on the company's own list too.",
    );
  });
});

describe('how a question reaches the screen', () => {
  const source = (path: string) =>
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', path), 'utf8');

  it.each([
    ['hr/holidays-screen.tsx', 1],
    ['hr/offices-screen.tsx', 1],
  ])('%s keeps its page in view while one is fetched', (path, questions) => {
    // Without an empty loading state the page falls back to its grey outline (`loading.tsx`).
    const fetched = source(path).split('= dynamic(').slice(1);
    expect(fetched).toHaveLength(questions);
    for (const call of fetched) expect(call.split(');\n')[0]).toContain('loading: () => null');
  });

  it.each([
    'finance/tally-record-questions.tsx',
    'finance/claim-questions.tsx',
    'finance/month-payments.tsx',
    'my-work/take-back.tsx',
    'hr/attendance-questions.tsx',
    'hr/leave-questions.tsx',
    'tally/mark-removed.tsx',
  ])('%s asks with the question of the kit, which fetches itself in its place', (path) => {
    const text = source(path);
    expect(text).toContain("from '@shakti/ui/question'");
    expect(text).toContain('useAsking(');
    expect(text).not.toContain('next/dynamic');
  });

  it('the question before leaving a claim comes as the form opens, so it asks with no signal', () => {
    const editor = source('expenses/claim-editor.tsx');
    expect(editor).toContain('const guard = useLeaveGuard(changes > 0);');
    expect(editor).toContain('{guard.question}');
    expect(editor).not.toContain('next/dynamic');
    // Fetched by the guard in an effect of its own, which waits for nothing to be unsaved or asked.
    const guard = source('screens/use-leave-guard.tsx');
    expect(guard).not.toContain('next/dynamic');
    expect(guard).toMatch(/useEffect\(\(\) => \{\n {4}import\('\.\/leave-question'\)/);
  });
});
