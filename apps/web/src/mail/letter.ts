// The one plain letter every email is set as (docs/08-design-system.md §6, §11). A letter is
// written once and goes out in two forms with the same words: plain text, complete on its own,
// and a page of simple HTML. The page is always light, loads nothing (no picture, font, script or
// tracking) and has one column that fits a small phone, so a mail program that drops styles still
// shows it in order. Its colours and sizes are the tokens' light values written in, since mail
// programs read no style sheet of ours; every word is escaped by the papers' own builder.
import { colors, scale, type ColorToken } from '@shakti/tokens';
import { html, type Html } from '../print/html';

export interface Letter {
  /** Who writes, over the heading: Shakti Prime, or the company a paper comes from. */
  from: string;
  heading: string;
  /** The message, a paragraph each; a list of lines is a paragraph of its own. */
  message: readonly (string | readonly string[])[];
  /** The one thing to do: the button's words, its address and what is said under it. */
  action?: { text: string; url: string; note: string };
  /** What a reader may ask, with its answer. */
  more?: readonly { when: string; answer: string }[];
  /** Who signs it, a line each: the person, then their company. */
  signed?: readonly string[];
  /** The last line: who sent this, and whether a reply is read. */
  foot?: string;
}

/** One line of a mail or its subject: a name typed over two lines stays on one. */
export const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * How a letter to a colleague greets them (§11.1, rule 6): the first word of their name as it is
 * recorded, or the whole name when that word is a letter, initials or a short form ("K Sharma",
 * "A.K. Meena", "Md. Irfan").
 */
export function firstName(name: string): string {
  const whole = oneLine(name);
  const [first = whole] = whole.split(' ');
  return /^(\p{L}|(\p{L}\.)+\p{L}|\S*\.)$/u.test(first) ? whole : first;
}

function textForm(letter: Letter): string {
  const { from, heading, message, action, more = [], signed, foot } = letter;
  return [
    from,
    heading,
    ...message.map((part) => (typeof part === 'string' ? part : part.join('\n'))),
    ...(action === undefined ? [] : [`${action.text}:\n${action.url}\n${action.note}`]),
    ...more.map(({ when, answer }) => `${when}\n${answer}`),
    ...(signed === undefined ? [] : [signed.join('\n')]),
    ...(foot === undefined ? [] : [foot]),
  ].join('\n\n');
}

const light = (name: ColorToken): string => colors[name].light;

/** The colour of the words that stand on a coloured ground. */
const wordsOn = (ground: 'accent'): string => light(`${ground}-fg`);

/** Type for the page: a size of the scale, a line height that grows with a reader's own size. */
const type = (size: 'h1' | 'h3' | 'body', color: string, weight: 400 | 600 = 400): string => {
  const { size: px, line } = scale.font[size];
  return `font-size:${String(px)}px;line-height:${(line / px).toFixed(2)};color:${color};font-weight:${String(weight)};`;
};

/**
 * The words with every date and number that has dashes in it kept whole: it moves to the next line
 * rather than break at a dash, and still breaks where it is wider than the screen.
 */
const words = (text: string): Html[] =>
  text
    .split(/([\p{L}\d/]*\d-\d[\p{L}\d/-]*)/u)
    .map((part, i) =>
      i % 2 === 1 ? html`<span style="display:inline-block;">${part}</span>` : html`${part}`,
    );

const FACES = "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const PLAIN_TABLE = 'border-collapse:separate;border-spacing:0;';

function htmlForm(letter: Letter, subject: string): string {
  const { from, heading, message, action, more = [], signed, foot } = letter;
  const paragraph = (text: string, style = type('h3', light('text'))): Html =>
    html`<p style="margin:0 0 16px;${style}">${words(text)}</p>`;
  const list = (lines: readonly string[]): Html =>
    html`<ul style="margin:0 0 16px;padding:0 0 0 20px;${type('h3', light('text'))}">
      ${lines.map((line) => html`<li style="margin:0 0 4px;">${words(line)}</li>`)}
    </ul>`;
  const button =
    action &&
    html`<table
        role="presentation"
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="${PLAIN_TABLE}margin:8px 0;"
      >
        <tr>
          <td
            bgcolor="${light('accent')}"
            style="background-color:${light('accent')};border-radius:${String(scale.radius.md)}px;mso-padding-alt:12px 20px;"
          >
            <a
              href="${action.url}"
              style="display:inline-block;padding:12px 20px;font-family:${FACES};${type('h3', wordsOn('accent'), 600)}text-decoration:none;"
              >${action.text}</a
            >
          </td>
        </tr>
      </table>
      ${paragraph(action.note, type('body', light('text-muted')))}`;
  const questions = more.map(
    ({ when, answer }) =>
      html`<h2 style="margin:16px 0 2px;${type('h3', light('text'), 600)}">${words(when)}</h2>
        <p style="margin:0;${type('h3', light('text'))}">${words(answer)}</p>`,
  );
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
        <title>${subject}</title>
      </head>
      <body style="margin:0;padding:0;background-color:${light('bg')};color-scheme:light only;">
        <table
          role="presentation"
          width="100%"
          cellpadding="0"
          cellspacing="0"
          border="0"
          bgcolor="${light('bg')}"
          style="${PLAIN_TABLE}background-color:${light('bg')};"
        >
          <tr>
            <td align="center" style="padding:24px 16px;">
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                border="0"
                style="${PLAIN_TABLE}max-width:560px;"
              >
                <tr>
                  <td
                    align="left"
                    style="text-align:left;font-family:${FACES};overflow-wrap:anywhere;word-break:break-word;"
                  >
                    ${paragraph(from, type('h3', light('text'), 600))}
                    <h1 style="margin:0 0 16px;${type('h1', light('text'), 600)}">
                      ${words(heading)}
                    </h1>
                    ${message.map((part) => (typeof part === 'string' ? paragraph(part) : list(part)))}
                    ${button} ${questions}
                    ${signed && html`<p style="margin:0;${type('h3', light('text'))}">${signed.map((line, i) => html`${i > 0 && html`<br />`}${line}`)}</p>`}
                    ${foot !== undefined && html`<p style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid ${light('border')};${type('body', light('text-muted'))}">${foot}</p>`}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>`.value;
}

/**
 * A letter in its two forms. Its one address is on `site`, the app's own: a letter that would send
 * a person anywhere else is not written. A letter with no button needs no site.
 */
export function letterForms(
  letter: Letter,
  subject: string,
  site?: string,
): { text: string; html: string } {
  const { action } = letter;
  if (action && (site === undefined || new URL(action.url).origin !== new URL(site).origin)) {
    throw new Error('a letter’s button opens the app’s own site only');
  }
  return { text: textForm(letter), html: htmlForm(letter, subject) };
}
