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
  });

  it('Undo names the payment, the order and what is taken back', () => {
    const intro = { ...record, party: 'Sambhar', hasParty: 'yes', order: 'SS/SO/9121' };
    expect(tally('undo.detail', { ...intro, hasOrder: 'yes' })).toBe(
      'Receipt RCT/9111 of ₹13,945.00 from Sambhar is matched to order SS/SO/9121.',
    );
    expect(tally('undo.detail', { ...intro, hasOrder: 'no' })).toBe(
      "Receipt RCT/9111 of ₹13,945.00 from Sambhar is matched to an order you can't see.",
    );
    const effect = { type: 'receipt', applied: '₹13,945.00' };
    expect(tally('undo.effect', { ...effect, left: 'no' })).toBe(
      'Undoing it takes the ₹13,945.00 it paid back off the order, so that is owed again. The record then waits to be matched again.',
    );
    expect(tally('undo.effect', { ...effect, left: 'yes' })).toBe(
      'Undoing it takes the ₹13,945.00 it paid back off the order, so that is owed again. What it left over goes from To give back, and from any other order it was used for. The record then waits to be matched again.',
    );
  });

  it('Remove a holiday and Take an office out of use say whose days change', () => {
    const day = { name: 'Diwali', date: '08-11-2026' };
    expect(
      holidays('removeDialog.intro', { ...day, who: 'company', company: 'Agro Solar Hub' }),
    ).toBe('Diwali on 08-11-2026 is a day off for everyone in Agro Solar Hub.');
    expect(holidays('removeDialog.intro', { ...day, who: 'group', company: '' })).toBe(
      'Diwali on 08-11-2026 is a day off for everyone in all companies.',
    );
    expect(offices('takeOut.intro', { name: 'Chomu', company: 'Agro Solar Hub' })).toBe(
      'Check-ins of the people of Agro Solar Hub are no longer measured from Chomu.',
    );
    expect(offices('takeOut.effect')).not.toBe('');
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

  it.each(['hr/holidays-screen.tsx', 'hr/incentive-rules-screen.tsx', 'hr/setting-use.tsx'])(
    '%s asks with the question of the kit',
    (path) => {
      const text = source(path);
      expect(text).toContain("from '@shakti/ui/question'");
      expect(text).toContain('<Question');
      expect(text).not.toContain('next/dynamic');
    },
  );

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
    // Money's own question asks no more once what it named has changed; HR's names no sum.
    expect(text).toMatch(/from '(?:@shakti\/ui\/question|(?:\.|\.\.\/finance)\/asked-question)'/);
    expect(source('finance/asked-question.tsx')).toContain("from '@shakti/ui/question'");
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
