// A stock count's sheet for the record (docs/03-roadmap-appendix/phase3.md §7.3), made of the parts
// every paper shares (`paper.ts`): how many lines differ, the hub and what was counted stand first;
// then the lines that differ, those not counted and the rest, each with what the records held when it
// was counted, what was counted and the difference, the value only for a reader of costs; and room to
// sign. A4, light theme. It prints the Inventory Manager's review as it stands; no worker reads a count, so the
// expected quantities reach no one the review would not show them to.
import type { CompanyPrint } from './company';
import { printCopy } from './copy';
import { formatAmount, formatDate } from './format';
import { html } from './html';
import {
  answer,
  answerBand,
  cssText,
  footWords,
  linesTable,
  MARGIN,
  pairs,
  paperHead,
  paperPage,
  signingBlock,
  totalAlone,
  unbroken,
  type PrintDocument,
} from './paper';
import { lightColor, type TemplateOptions } from './styles';

export interface StockCountLinePrint {
  bin: string;
  item: string;
  sku: string;
  serial: string | null;
  /** The other bin the records had the serial in, and whether that bin is counted for it too. */
  foundFrom: { bin: string; hub: string; inCount: boolean } | null;
  /** Ledger quantities, `12.500`; the moved and expected ones may be below zero. */
  atStart: string;
  moved: string;
  expected: string;
  counted: string | null;
  variance: string | null;
  /** The variance's value, only for a reader of costs. */
  value: string | null;
}

export interface StockCountPrint {
  company: string;
  hub: string;
  scope: string;
  state: string;
  /** ISO instants. */
  startedAt: string;
  startedBy: string;
  postedAt: string | null;
  note: string | null;
  lines: StockCountLinePrint[];
  showsValues: boolean;
  netValue: string | null;
  /** The calendar date it was printed on, "YYYY-MM-DD" in IST. */
  printedOn: string;
}

/** A company by its name alone, which is all the count's screen reads of it. */
const named = (name: string): CompanyPrint => ({
  legalName: name,
  brandName: name,
  addressLines: [],
  gstin: null,
  phone: null,
  email: null,
  website: null,
  logo: null,
  letterhead: null,
  bank: null,
});

const css = `
table.lines>tbody>tr>td.item{width:40%;}
table.lines>*>tr>.num{padding-left:8px;padding-right:2px;}
.lines .bin{white-space:nowrap;}
.lines .bin.long{white-space:normal;min-width:32mm;}
.lines tr.group>th{text-align:left;font-size:14px;line-height:20px;font-weight:590;padding:14px 0 4px;border-bottom:1px solid var(--border);}
.lines tr.group{break-inside:avoid;break-after:avoid;}
.diff{font-weight:590;}
.count-note{margin-top:12px;overflow-wrap:anywhere;}
.found{margin-top:4px;text-align:right;color:var(--text-muted);}
@media screen{body{padding:15mm;}}
`;

/**
 * The sheet is printed by the browser of whoever opened it, not by the render worker, so its foot
 * and its page numbers are the page's own print rules.
 */
const pageCss = (foot: string, page: string) => `
@page{
size:A4;
margin:${MARGIN.top} ${MARGIN.right} ${MARGIN.bottom} ${MARGIN.left};
@bottom-left{content:${cssText(foot)};width:75%;text-align:left;vertical-align:top;padding-top:3mm;font:9pt/12pt Inter,system-ui,sans-serif;color:${lightColor('text-muted')};}
@bottom-right{content:${page};width:25%;text-align:right;vertical-align:top;padding-top:3mm;font:9pt/12pt Inter,system-ui,sans-serif;color:${lightColor('text-muted')};}
}
`;

/** A ledger quantity as printed: lakh grouping, no trailing zeros, its sign kept. */
function qty(value: string): string {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const kept = fraction.replace(/0+$/, '');
  const grouped = formatAmount(`${whole}.00`).replace(/\.00$/, '');
  const text = kept === '' ? grouped : `${grouped}.${kept}`;
  return negative && text !== '0' ? `-${text}` : text;
}

/** A difference with its sign: `+2`, `-1.5`, `0`. */
function signed(value: string): string {
  const text = qty(value);
  return Number(value) > 0 ? `+${text}` : text;
}

/** IST date and time of an instant, `27-11-2026 14:30`. */
function when(iso: string): string {
  const shifted = new Date(new Date(iso).getTime() + 330 * 60_000);
  const time = shifted.toISOString().slice(11, 16);
  return `${formatDate(shifted.toISOString().slice(0, 10))} ${time}`;
}

const differs = (line: StockCountLinePrint) =>
  line.variance !== null && Number(line.variance) !== 0;

/** The lines as the sheet lists them: those that differ, those not counted, then the rest. */
function groupsOf(lines: readonly StockCountLinePrint[]) {
  return {
    differ: lines.filter(differs),
    notCounted: lines.filter((line) => line.counted === null),
    agree: lines.filter((line) => line.counted !== null && !differs(line)),
  };
}

export function renderStockCountSheet(
  sheet: StockCountPrint,
  options: TemplateOptions = {},
): PrintDocument {
  const t = printCopy();
  const title = t('stockCount.title');
  const groups = groupsOf(sheet.lines);
  const columns = [
    t('stockCount.columns.bin'),
    t('stockCount.columns.item'),
    { num: t('stockCount.columns.atStart') },
    { num: t('stockCount.columns.moved') },
    { num: t('stockCount.columns.expected') },
    { num: t('stockCount.columns.counted') },
    { num: t('stockCount.columns.variance') },
    ...(sheet.showsValues ? [{ num: t('stockCount.columns.value') }] : []),
  ];
  const lineRow = (line: StockCountLinePrint) =>
    html`<tr>
      <td class="bin ${line.bin.length > 24 ? 'long' : ''}">${line.bin}</td>
      <td class="item">
        ${line.item}
        <div class="detail">${line.sku}</div>
        ${
          line.serial === null
            ? ''
            : html`<div class="detail">${t('stockCount.serial')} ${unbroken([line.serial])}</div>`
        }
        ${
          line.foundFrom === null
            ? ''
            : html`<div class="detail">
                ${t('stockCount.foundFrom', { bin: line.foundFrom.bin, hub: line.foundFrom.hub })}
              </div>`
        }
      </td>
      <td class="num">${qty(line.atStart)}</td>
      <td class="num">${signed(line.moved)}</td>
      <td class="num">${qty(line.expected)}</td>
      <td class="num">${line.counted === null ? t('stockCount.notCounted') : qty(line.counted)}</td>
      <td class="num ${differs(line) ? 'diff' : ''}">
        ${line.variance === null ? '' : signed(line.variance)}
      </td>
      ${
        sheet.showsValues
          ? html`<td class="num">${line.value === null ? '' : formatAmount(line.value)}</td>`
          : ''
      }
    </tr>`;
  const group = (heading: string, lines: readonly StockCountLinePrint[]) =>
    lines.length === 0
      ? []
      : [
          html`<tr class="group">
            <th colspan="${columns.length}" scope="colgroup">${heading}</th>
          </tr>`,
          ...lines.map(lineRow),
        ];
  const sign = (heading: string) => ({
    heading,
    rows: [
      { label: t('paper.sign.name') },
      { label: t('paper.sign.date') },
      { label: t('paper.sign.signature'), tall: true },
    ],
  });
  const ending = html`${
    sheet.showsValues && sheet.netValue !== null && sheet.lines.length > 0
      ? html`${totalAlone(t('stockCount.netValue'), sheet.netValue)}
        ${
          sheet.lines.some((l) => l.foundFrom?.inCount === false)
            ? html`<p class="found">${t('stockCount.foundElsewhere')}</p>`
            : ''
        }`
      : ''
  }
  ${signingBlock([
    sign(t('stockCount.signCounted')),
    sign(t('stockCount.signReviewed')),
    sign(t('stockCount.signApproved')),
  ])}`;
  const body = html`${paperHead(
    {
      company: named(sheet.company),
      title,
      facts: [[t('stockCount.printedOn'), formatDate(sheet.printedOn)]],
    },
    t,
  )}
  ${answerBand([
    answer(
      t('stockCount.differ'),
      t('stockCount.differOf', { count: groups.differ.length, total: sheet.lines.length }),
      groups.notCounted.length === 0
        ? []
        : [t('stockCount.notCountedLines', { count: groups.notCounted.length })],
    ),
    answer(t('stockCount.hub'), sheet.hub, [t('stockCount.scopeOf', { scope: sheet.scope })]),
    pairs([
      [t('stockCount.state'), sheet.state],
      [t('stockCount.started'), when(sheet.startedAt)],
      [t('stockCount.startedBy'), sheet.startedBy],
      ...(sheet.postedAt === null ? [] : [[t('stockCount.posted'), when(sheet.postedAt)] as const]),
    ]),
  ])}
  ${
    sheet.note === null
      ? ''
      : html`<p class="count-note"><strong>${t('stockCount.note')}</strong>: ${sheet.note}</p>`
  }
  ${linesTable(
    columns,
    sheet.lines.length === 0
      ? [
          html`<tr>
            <td colspan="${columns.length}">${t('stockCount.empty')}</td>
          </tr>`,
        ]
      : [
          ...group(t('stockCount.groups.differ'), groups.differ),
          ...group(t('stockCount.groups.notCounted'), groups.notCounted),
          ...group(t('stockCount.groups.agree'), groups.agree),
        ],
    ending,
  )}`;
  const foot = footWords(
    { company: named(sheet.company), paper: title, number: sheet.hub, printedOn: sheet.printedOn },
    t,
  );
  // The browser counts the pages; the sentence stays whole in the catalogue.
  const page = cssText(t('paper.page', { page: '\u0001', total: '\u0002' }))
    .replace('\\1 ', '" counter(page) "')
    .replace('\\2 ', '" counter(pages) "');
  return {
    html: paperPage({
      title: t('stockCount.fileTitle', { hub: sheet.hub }),
      css: css + pageCss(foot, page),
      body,
      options,
    }),
    options: { format: 'A4', margin: MARGIN },
  };
}
