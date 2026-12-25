import { colors } from '@shakti/tokens';
import { describe, expect, it } from 'vitest';
import { expectSameLetter } from '../../tests/support/letter';
import { firstName, letterForms, oneLine, type Letter } from './letter';

const SITE = 'https://bos.shakti.test';
const letter: Letter = {
  from: 'Shakti Prime',
  heading: 'Meena, a heading',
  message: ['A first paragraph.', ['Shakti Supreme: Accounts', 'RCREF: HR Admin']],
  action: { text: 'Do it now', url: `${SITE}/do?a=1&b=2`, note: 'Until 11:20.' },
  more: [{ when: 'If it does not open', answer: 'Ask your manager.' }],
  foot: 'Sent by Shakti Prime.',
};

describe('a letter’s two forms', () => {
  it('say the same words and hold the same one address', () => {
    expectSameLetter(letterForms(letter, 'A subject', SITE), `${SITE}/do?a=1&b=2`);
    const { from, heading, message } = letter;
    expectSameLetter(letterForms({ from, heading, message }, 'A subject'));
  });

  it('is plain text that is complete on its own', () => {
    expect(letterForms(letter, 'A subject', SITE).text).toBe(`Shakti Prime

Meena, a heading

A first paragraph.

Shakti Supreme: Accounts
RCREF: HR Admin

Do it now:
${SITE}/do?a=1&b=2
Until 11:20.

If it does not open
Ask your manager.

Sent by Shakti Prime.`);
  });

  it('is signed on lines of their own, before the last line', () => {
    const signed = { ...letter, signed: ['Asha Verma', 'Shakti Supreme'] };
    const mail = letterForms(signed, 'A subject', SITE);
    expect(mail.text).toMatch(/\n\nAsha Verma\nShakti Supreme\n\nSent by Shakti Prime\.$/);
    expect(mail.html).toMatch(/Asha Verma<br \/>Shakti Supreme<\/p>/);
    expectSameLetter(mail, `${SITE}/do?a=1&b=2`);
  });

  it('keeps a date and a paper’s number whole, and leaves every other dash alone', () => {
    const says = 'SS/PO/2026-27/0007 of 23-12-2026, from Om-Prakash.';
    const mail = letterForms({ from: 'Shakti Prime', heading: 'A heading', message: [says] }, 'A');
    const whole = (part: string) => `<span style="display:inline-block;">${part}</span>`;
    expect(mail.html).toContain(
      `${whole('SS/PO/2026-27/0007')} of ${whole('23-12-2026')}, from Om-Prakash.</p>`,
    );
    expect(mail.text).toContain(says);
    expectSameLetter(mail);
  });

  it('opens the app’s own site only', () => {
    for (const url of ['https://elsewhere.example/do', 'http://bos.shakti.test/do']) {
      expect(() =>
        letterForms({ ...letter, action: { text: 'Do it', url, note: '' } }, 'A subject', SITE),
      ).toThrow('own site only');
    }
    expect(() => letterForms(letter, 'A subject')).toThrow('own site only');
  });

  it('keeps markup in any of its words as text', () => {
    const typed = '<img src=x onerror=alert(1)>"\'&';
    const { html } = letterForms(
      {
        from: typed,
        heading: typed,
        message: [typed, [typed]],
        action: { text: typed, url: SITE, note: typed },
        more: [{ when: typed, answer: typed }],
        foot: typed,
      },
      typed,
      SITE,
    );
    expect(html).not.toContain('<img');
    expect(html.match(/&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;/g)).toHaveLength(10);
  });

  it('is light whatever the reader’s own theme, in the tokens’ values', () => {
    const { html } = letterForms(letter, 'A subject', SITE);
    expect(html).toContain('<meta name="color-scheme" content="light only" />');
    const used = new Set(html.match(/#[0-9a-f]{6}\b/gi));
    const light = new Set<string>(Object.values(colors).map((c) => c.light));
    expect([...used].filter((colour) => !light.has(colour))).toEqual([]);
    expect(used.size).toBeGreaterThan(3);
  });
});

describe('firstName', () => {
  it.each([
    ['Meena Kumari', 'Meena'],
    ['  Meena \n Kumari ', 'Meena'],
    ['Meena', 'Meena'],
    // A letter or initials alone would greet nobody.
    ['K. Sharma', 'K. Sharma'],
    ['K Sharma', 'K Sharma'],
    ['A.K. Meena', 'A.K. Meena'],
    ['A.K Meena', 'A.K Meena'],
    ['Om Prakash', 'Om'],
    // Nor would a short form before the name.
    ['Md. Irfan', 'Md. Irfan'],
    ['Dr. A K Meena', 'Dr. A K Meena'],
    ['Smt. Kavita Devi', 'Smt. Kavita Devi'],
    ['Lt.Col. Ajay Singh', 'Lt.Col. Ajay Singh'],
    ['Md Irfan', 'Md'],
  ])('%j is greeted as %s', (name, greeted) => {
    expect(firstName(name)).toBe(greeted);
  });

  it('keeps a name typed over two lines on one', () => {
    expect(oneLine('Asha\r\nVerma')).toBe('Asha Verma');
  });
});
