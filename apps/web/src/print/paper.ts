// What every paper of a company is made of (docs/08-design-system.md §6 Print templates): the head,
// one band of answers, the lines, the totals with the tax for each rate, the box that says a paper
// is cancelled, the place to sign, and the foot. Each template puts these parts in its own order
// and holds no style that is here. Light tokens only, and never the accent: a paper is the
// company's, not the product's. Nothing is written under 12 px (9 pt). Every amount arrives
// computed; a part only places it.
import { companyBlock, companyCss, letterheadStrip, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatAmount, formatDate, formatRupees } from './format';
import { html, trusted, type Html } from './html';
import type { PdfOptions } from './renderer';
import { baseCss, interFontFaces, lightColor, type TemplateOptions } from './styles';

export interface PrintDocument {
  html: string;
  options: PdfOptions;
}

/** The A4 margins of a paper. */
export const MARGIN = { top: '15mm', right: '15mm', bottom: '18mm', left: '15mm' };

const paperCss = `
p{margin:0;}
h3{font-size:14px;line-height:20px;font-weight:590;margin:14px 0 4px;break-after:avoid;}
strong{font-weight:590;}
.label{color:var(--text-muted);font-size:12px;line-height:16px;}
.head{display:flex;justify-content:space-between;gap:24px;padding-bottom:12px;border-bottom:2px solid var(--text);break-inside:avoid;}
.head h1,.head h2{font-size:21px;line-height:28px;font-weight:590;letter-spacing:-0.015em;}
.head .meta{text-align:right;flex:0 1 auto;max-width:55%;}
.head .meta h2.long{font-size:17px;}
.head .meta dl{margin:2px 0 0;display:grid;grid-template-columns:auto auto;gap:0 14px;justify-content:end;}
.head .meta dt{color:var(--text-muted);}
.head .meta dd{margin:0;font-weight:590;font-variant-numeric:tabular-nums;}
.band{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:20px;margin-top:14px;padding:14px 18px;border-radius:8px;background:var(--surface-2);break-inside:avoid;}
.band.money{grid-auto-flow:row;grid-template-columns:1.15fr .8fr 1.15fr;}
.band .value{display:block;font-weight:590;font-size:17px;line-height:24px;letter-spacing:-0.012em;overflow-wrap:anywhere;}
.band .value.large{font-size:25px;line-height:38px;letter-spacing:-0.022em;}
.band .value.largest{font-size:30px;line-height:38px;letter-spacing:-0.022em;white-space:nowrap;}
.band .value.fitted{font-size:20px;line-height:38px;white-space:nowrap;}
.band p{overflow-wrap:anywhere;}
.band dl{margin:0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:3px 12px;align-content:start;}
.band dt{color:var(--text-muted);}
.band dd{margin:0;font-weight:510;overflow-wrap:anywhere;}
.write{display:block;height:22px;border-bottom:1px solid var(--text-muted);}
.whom{display:flex;justify-content:space-between;gap:24px;margin:14px 0 12px;break-inside:avoid;}
.whom>div{max-width:62%;overflow-wrap:anywhere;}
table{border-collapse:separate;border-spacing:0;}
table.lines{width:100%;margin-top:12px;}
table.lines thead{display:table-header-group;}
table.lines>thead>tr>th,table.small th{font-weight:510;font-size:12px;line-height:16px;color:var(--text-muted);text-align:left;padding:5px 8px;border-bottom:1px solid var(--text);vertical-align:bottom;}
table.lines>thead>tr>th.num,table.small th.num{text-align:right;}
table.lines>tbody>tr>td{padding:4px 8px;border-bottom:1px solid var(--border);vertical-align:top;overflow-wrap:anywhere;}
table.lines>tbody>tr>td.num,table.lines>tbody>tr>td.code{overflow-wrap:normal;}
table.lines>*>tr>:first-child,table.small tr>:first-child{padding-left:0;}
table.lines>*>tr>:last-child,table.small tr>:last-child{padding-right:0;}
table.lines>tbody>tr{break-inside:avoid;}
table.lines>tbody>tr>td.no{text-align:left;}
table.lines .detail{color:var(--text-muted);font-size:12px;line-height:16px;}
.whole{display:inline-block;max-width:100%;overflow-wrap:anywhere;}
.day{white-space:nowrap;}
table.lines>tbody>tr.ending{break-before:avoid;}
table.lines>tbody>tr.ending>td{padding:0;border:0;}
/* What closes the paper has no say in the widths of the columns above it. */
.ending>td>div{width:0;min-width:100%;}
.sum{display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:40px;margin-top:10px;}
table.small{width:100%;}
table.small th{padding:4px 8px;}
table.small td{padding:3px 8px;font-size:12px;line-height:16px;border-bottom:1px solid var(--border);}
table.small tr.on td{font-weight:590;}
.words{margin-top:8px;}
table.totals{width:100%;}
table.totals td{padding:2px 0;}
table.totals tr.total td{border-top:1px solid var(--text);font-weight:590;font-size:15px;line-height:22px;padding-top:6px;}
table.totals.alone{width:auto;min-width:320px;margin:4px 0 0 auto;break-inside:avoid;}
table.totals.alone tr.total td{border-top:0;}
table.totals.alone td+td{padding-left:24px;}
.aside{margin-top:12px;color:var(--text-muted);}
.void{margin-top:14px;padding:14px 18px;border:2px solid var(--danger);border-radius:8px;break-inside:avoid;}
.void strong{display:block;font-size:22px;line-height:30px;color:var(--danger);}
.signs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:28px;margin-top:14px;break-inside:avoid;}
.signs h3{font-size:13px;line-height:18px;margin:0;overflow-wrap:anywhere;}
.signs.boxed>div{border:1px solid var(--text);border-radius:8px;padding:12px 16px 16px;}
.signs dl{margin:0;display:flex;flex-wrap:wrap;gap:0 20px;}
.signs dl div{display:flex;gap:10px;align-items:flex-end;flex:1 1 100%;min-width:0;min-height:30px;border-bottom:1px solid var(--text-muted);}
.signs dl div.tall{min-height:44px;}
.signs dl div.known{min-height:26px;padding-top:6px;align-items:baseline;border-bottom:0;}
.signs dl div.half{flex:1 1 34%;}
.signs dt{color:var(--text-muted);font-size:12px;line-height:16px;padding-bottom:3px;white-space:nowrap;}
.signs dd{margin:0;padding-bottom:2px;min-width:0;overflow-wrap:anywhere;}
`;

export interface PaperFoot {
  company: CompanyPrint;
  /** The paper's name and number, so that a loose sheet is known. */
  paper: string;
  number: string;
  /** "YYYY-MM-DD", on the papers that say when they were printed. */
  printedOn?: string;
}

/** The foot's sentence: whose paper it is, which one, and the day it was printed where it says so. */
export function footWords(foot: PaperFoot, t: PrintCopy): string {
  return [
    t('paper.foot', {
      company: foot.company.brandName,
      paper: foot.paper,
      number: foot.number,
    }).trim(),
    ...(foot.printedOn === undefined
      ? []
      : [t('paper.printedOn', { date: formatDate(foot.printedOn) })]),
  ].join(' · ');
}

/** That a paper is cancelled, with the day in India where the record holds it: its box and its foot say it. */
export const cancelledWords = (on: string | null, t: PrintCopy): string =>
  on === null ? t('paper.cancelled') : t('paper.cancelledOn', { date: formatDate(on) });

/**
 * The foot of every page as Chromium draws it: its own small document, which the page's styles do
 * not reach, so it carries the Latin font subset and the colour tokens as literals. Chromium
 * fills the two page numbers in; the sentence stays whole in the catalogue. `cancelled` stands over
 * the foot of a paper that no longer holds: its box is on the first page only, and a sheet of it
 * found alone must not look valid.
 */
export function footTemplate(
  left: string,
  options: TemplateOptions = {},
  cancelled?: string,
): string {
  const t = printCopy();
  const page = html`${t('paper.page', { page: '\u0001', total: '\u0002' })}`.value
    .replace('\u0001', '<span class="pageNumber"></span>')
    .replace('\u0002', '<span class="totalPages"></span>');
  const fonts = options.fonts === 'viewer' ? '' : (interFontFaces().split('\n')[0] ?? '');
  // A foot too long for one line breaks between its parts, never inside a number or a date.
  const parts = left.split(' · ');
  const said = parts.map(
    (part, i) =>
      html`<span style="display:inline-block;"
        >${part}${i === parts.length - 1 ? '' : ' ·'}</span
      > `,
  );
  return html`<div
    style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;align-items:flex-end;gap:24px;font-family:Inter,system-ui,sans-serif;font-size:9pt;line-height:12pt;color:${lightColor('text-muted')};"
  >
    <style>
      ${trusted(fonts)}
    </style>
    <span
      >${
        cancelled === undefined
          ? ''
          : html`<strong
              style="display:block;font-size:12pt;line-height:16pt;font-weight:590;color:${lightColor('danger')};"
              >${cancelled}</strong
            >`
      }${said}</span
    ><span style="white-space:nowrap;">${trusted(page)}</span>
  </div>`.value;
}

/** A page of ours: the parts' styles, and a policy that lets it load nothing from anywhere. */
export function paperPage(page: {
  title: string;
  /** Rules of this paper alone. */
  css?: string;
  body: Html;
  options?: TemplateOptions;
}): string {
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <title>${page.title}</title>
        <style>
          ${trusted(baseCss(page.options))}${trusted(companyCss)}${trusted(paperCss)}${trusted(page.css ?? '')}
        </style>
      </head>
      <body>
        ${page.body}
      </body>
    </html>`.value;
}

/**
 * An A4 paper of a company, with its foot on every page; `cancelled` is what every page of one that
 * no longer holds says (`cancelledWords`).
 */
export function paperDocument(
  paper: { title: string; css?: string; body: Html; foot: string; cancelled?: string },
  options: TemplateOptions = {},
): PrintDocument {
  return {
    html: paperPage({ ...paper, options }),
    options: {
      format: 'A4',
      margin: MARGIN,
      headerTemplate: '<span></span>',
      footerTemplate:
        options.fonts === 'viewer'
          ? '<span></span>'
          : footTemplate(paper.foot, options, paper.cancelled),
    },
  };
}

/** A label and its value, as the head's facts and the pairs of a band print them. */
export type Pair = readonly [label: string, value: string];

/** The company at the left; the paper's name, at the same size, and its own facts at the right. */
export function paperHead(
  head: { company: CompanyPrint; title: string; facts: readonly Pair[]; strip?: boolean },
  t: PrintCopy,
): Html {
  return html`${head.strip === false ? '' : letterheadStrip(head.company)}
    <header class="head">
      ${companyBlock(head.company, t)}
      <div class="meta">
        <h2${trusted(head.title.length > 26 ? ' class="long"' : '')}>${head.title}</h2>
        <dl>
          ${head.facts.map(
            ([label, value]) =>
              html`<dt>${label}</dt>
                <dd>${value}</dd>`,
          )}
        </dl>
      </div>
    </header>`;
}

/** A line to write on, for what no record holds yet. */
export const toWrite = (): Html => html`<span class="write"></span>`;

/** Pairs of a label and its value, or a line to write it on. */
export function pairs(rows: readonly (readonly [label: string, value: string | null])[]): Html {
  return html`<dl>
    ${rows.map(
      ([label, value]) =>
        html`<dt>${label}</dt>
          <dd>${value ?? toWrite()}</dd>`,
    )}
  </dl>`;
}

/** One thing the reader looks for first: what it is, the answer, and what stands under it. */
export function answer(label: string, value: string, under: readonly (string | Html)[] = []): Html {
  return html`<div>
    <p class="label">${label}</p>
    <strong class="value">${value}</strong>
    ${under.map((line) => html`<p>${line}</p>`)}
  </div>`;
}

/** The band of at most three answers under the head. */
export function answerBand(answers: readonly Html[]): Html {
  return html`<section class="band">${answers}</section>`;
}

/** An amount said large: its paise only when it has some, and smaller when it has many digits. */
export function largeRupees(amount: string): { text: string; size: 'largest' | 'fitted' } {
  const text = formatRupees(amount).replace(/\.00$/, '');
  return { text, size: text.length > 13 ? 'fitted' : 'largest' };
}

/** Who the paper is for, and the state GST is charged in. */
export function forWhom(
  whom: { name: string; addressLines: readonly string[]; gstin?: string; phone?: string },
  placeOfSupply: string,
  t: PrintCopy,
): Html {
  return html`<section class="whom">
    <div>
      <p class="label">${t('paper.for')}</p>
      <p><strong>${whom.name}</strong></p>
      ${whom.addressLines.map((line) => html`<p>${line}</p>`)}
      ${whom.phone ? html`<p>${t('company.phone')}: ${whom.phone}</p>` : ''}
      ${whom.gstin ? html`<p>${t('company.gstin')}: ${whom.gstin}</p>` : ''}
    </div>
    <div>
      <p class="label">${t('paper.placeOfSupply')}</p>
      <p>${placeOfSupply}</p>
    </div>
  </section>`;
}

/**
 * The lines' table; its heading stands on every page and no line breaks over two. `ending` is what
 * closes the paper (the totals, the words, the terms, the signatures): it is the table's last row,
 * because Chromium keeps a row with the one before it, and nothing else, once a table has run over a
 * page. So the ending never stands on a page alone: when it does not fit, the last line goes with it.
 */
export function linesTable(
  columns: readonly (string | { num: string })[],
  rows: readonly Html[],
  ending?: Html,
): Html {
  return html`<table class="lines">
    <thead>
      <tr>
        ${columns.map((column) =>
          typeof column === 'string'
            ? html`<th>${column}</th>`
            : html`<th class="num">${column.num}</th>`,
        )}
      </tr>
    </thead>
    <tbody>
      ${rows}
      ${
        ending === undefined
          ? ''
          : html`<tr class="ending">
              <td colspan="${columns.length}"><div>${ending}</div></td>
            </tr>`
      }
    </tbody>
  </table>`;
}

export interface TaxHeadPrint {
  tax: 'CGST' | 'SGST' | 'IGST';
  amount: string;
}

export interface TotalsPrint {
  taxable: string;
  taxes: TaxHeadPrint[];
  rounding: string;
  total: string;
}

/** Codes and serial numbers after one another, none of them broken over two lines that can stand on one. */
export const unbroken = (codes: readonly string[]): Html =>
  html`${codes.map(
    (code, index) =>
      html`<span class="whole">${code}${index === codes.length - 1 ? '' : ','}</span> `,
  )}`;

/** A phone number inside a sentence, which no line end may break in two. */
export const phoneInWords = (phone: string): string => phone.replace(/ /g, '\u00a0');

/** A sentence whose dates no line end may break in two: Chromium breaks after a hyphen. */
export const datesUnbroken = (sentence: string): Html =>
  html`${sentence
    .split(/(\b\d{2}-\d{2}-\d{4}\b)/)
    .map((part, index) => (index % 2 === 1 ? html`<span class="day">${part}</span>` : part))}`;

/** The totals, in rows of one height: before GST, each tax, the rounding and the total. */
export function totalsTable(totals: TotalsPrint, t: PrintCopy): Html {
  const row = (label: string, amount: string) =>
    html`<tr>
      <td>${label}</td>
      <td class="num">${formatRupees(amount)}</td>
    </tr>`;
  return html`<table class="totals">
    ${row(t('paper.beforeGst'), totals.taxable)} ${totals.taxes.map((x) => row(x.tax, x.amount))}
    ${row(t('paper.rounding'), totals.rounding)}
    <tr class="total">
      <td>${t('paper.total')}</td>
      <td class="num">${formatRupees(totals.total)}</td>
    </tr>
  </table>`;
}

/** One total by itself at the right, without the rows that make it. */
export function totalAlone(label: string, amount: string): Html {
  return html`<table class="totals alone">
    <tr class="total">
      <td>${label}</td>
      <td class="num">${formatRupees(amount)}</td>
    </tr>
  </table>`;
}

/** The tax of the lines charged at one rate, or at a works contract's two (`taxByRate`). */
export interface TaxRatePrint {
  /** The rate in words, `18%`. */
  rate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
}

/** The tax for each GST rate; its columns are the heads the totals name. */
export function taxRatesTable(
  rates: readonly TaxRatePrint[],
  heads: readonly TaxHeadPrint[],
  t: PrintCopy,
): Html | '' {
  if (rates.length === 0) return '';
  const of = { CGST: 'cgst', SGST: 'sgst', IGST: 'igst' } as const;
  return html`<table class="small rates">
    <thead>
      <tr>
        <th>${t('paper.taxRates.rate')}</th>
        <th class="num">${t('paper.taxRates.on')}</th>
        ${heads.map((head) => html`<th class="num">${t('paper.taxRates.tax', { tax: head.tax })}</th>`)}
      </tr>
    </thead>
    <tbody>
      ${rates.map(
        (rate) =>
          html`<tr>
            <td>${rate.rate}</td>
            <td class="num">${formatAmount(rate.taxable)}</td>
            ${heads.map((head) => html`<td class="num">${formatAmount(rate[of[head.tax]])}</td>`)}
          </tr>`,
      )}
    </tbody>
  </table>`;
}

/** The total written out. */
export function totalInWords(words: string, t: PrintCopy): Html {
  return html`<div class="words">
    <p class="label">${t('paper.inWords')}</p>
    <p>${words}</p>
  </div>`;
}

/** What stands in place of the answers on a paper that no longer holds, in words and in red. */
export function cancelledBox(on: string | null, what: string, t: PrintCopy): Html {
  return html`<section class="void">
    <strong>${cancelledWords(on, t)}</strong>
    <p>${what}</p>
  </section>`;
}

/** A row of a signing box: what is known, or a line to write it on. */
export interface SignRow {
  label: string;
  /** What a record holds; an empty value prints the line. */
  value?: string | null;
  /** Room to sign in. */
  tall?: boolean;
  /** Half a line, beside the next half. */
  half?: boolean;
}

export interface SignBox {
  heading: string;
  /** A sentence the signer agrees to, or the signer's standing. */
  note?: string;
  rows: readonly SignRow[];
}

/**
 * The places to sign, side by side, never broken over two pages. A line is printed for whatever is
 * not known; a name is printed only when a record holds it.
 */
export function signingBlock(boxes: readonly SignBox[], style: 'plain' | 'boxed' = 'plain'): Html {
  const line = (row: SignRow) =>
    html`<div class="${row.value ? 'known' : row.tall ? 'tall' : 'line'} ${row.half ? 'half' : ''}">
      <dt>${row.label}</dt>
      <dd>${row.value ?? ''}</dd>
    </div>`;
  return html`<section class="signs ${style}">
    ${boxes.map(
      (box) =>
        html`<div>
          <h3>${box.heading}</h3>
          ${box.note === undefined ? '' : html`<p class="label">${box.note}</p>`}
          <dl>${box.rows.map(line)}</dl>
        </div>`,
    )}
  </section>`;
}

/** The signature for the company, with the name of whoever stands behind the paper. */
export function companySigns(company: CompanyPrint, name: string | null, t: PrintCopy): SignBox {
  return {
    heading: t('paper.sign.for', { company: company.legalName }),
    rows: [
      { label: t('paper.sign.signature'), tall: true },
      { label: t('paper.sign.name'), value: name },
    ],
  };
}

/** Words as a CSS string: every character but a plain letter, digit or space by its code point. */
export const cssText = (words: string): string =>
  `"${words.replace(/[^A-Za-z0-9 ]/gu, (c) => `\\${(c.codePointAt(0) ?? 0).toString(16)} `)}"`;
