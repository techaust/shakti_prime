// A4 handover kit (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06), made of the parts every
// paper shares (`paper.ts`), on the selling company's letterhead without its bank account: whose site
// it is, the handover day and, for PM Surya Ghar, the maintenance contract stand first; then what the
// kit holds, the warranty of each product with its serial numbers, whom to call, the other items
// delivered, and the commissioning report and net meter certificate drawn from their masked copies.
// Records only: no price, rate, cost or value, no customer's phone number and no identity digit
// reach it. Only the render worker prints it (ADR 0009).
import type { HandoverKitForPrint } from '@shakti/contracts';
import { imageSource, type CompanyPrint, type PrintImage } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatDate } from './format';
import { html, type Html } from './html';
import {
  answer,
  answerBand,
  datesUnbroken,
  footWords,
  linesTable,
  paperDocument,
  paperHead,
  phoneInWords,
  unbroken,
  type PrintDocument,
} from './paper';

const css = `
ul.holds{margin:0;padding-left:18px;}
table.lines>tbody>tr>td.serials{width:46%;}
table.lines>tbody>tr.long{break-inside:auto;}
.product{font-weight:590;}
.call{margin-top:10px;}
section.certificate{break-before:page;}
section.certificate img{display:block;max-width:100%;max-height:245mm;margin:0 auto 8px;object-fit:contain;break-inside:avoid;}
`;

/** A certificate as the kit prints it: its requirement and its masked copy's pages as images. */
export interface HandoverKitCertificate {
  requirementKey: HandoverKitForPrint['certificates'][number]['requirementKey'];
  /** Null when no document is filed, or its file cannot be read. */
  pages: PrintImage[] | null;
}

/** What the template prints: the kit as the definer read it, with its certificates drawn. */
export interface HandoverKitPrint {
  kit: HandoverKitForPrint;
  certificates: HandoverKitCertificate[];
}

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/** A row with more serials than about half a page holds may run over to the next page. */
const ROW_BREAKS_OVER = 40;

interface WarrantyRow {
  itemName: string;
  startsOn: string | null;
  endsOn: string | null;
  serials: string[];
}

/** The installed serials, those of one product with the same dates in one row. */
export function warrantyRows(serials: HandoverKitForPrint['serials']): WarrantyRow[] {
  const rows = new Map<string, WarrantyRow>();
  for (const { itemName, serialNo, startsOn, endsOn } of serials) {
    const key = JSON.stringify([itemName, startsOn, endsOn]);
    const row = rows.get(key) ?? { itemName, startsOn, endsOn, serials: [] };
    row.serials.push(serialNo);
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** Whom to call about a product, by what the company's record holds; nothing when it holds neither. */
function whomToCall(company: CompanyPrint, t: PrintCopy): Html | '' {
  const { brandName, email } = company;
  const phone = company.phone === null ? null : phoneInWords(company.phone);
  const line =
    phone !== null && email !== null
      ? t('handoverKit.callOrWrite', { company: brandName, phone, email })
      : phone !== null
        ? t('handoverKit.call', { company: brandName, phone })
        : email !== null
          ? t('handoverKit.write', { company: brandName, email })
          : null;
  return line === null ? '' : html`<p class="call">${line}</p>`;
}

/** The PDF of a handover kit, on the company's letterhead without the bank account. */
export function renderHandoverKit(
  print: HandoverKitPrint,
  company: CompanyPrint,
  printedOn: string,
): PrintDocument {
  const t = printCopy();
  const { kit } = print;
  const state = (code: string | null) => {
    if (code === null) return null;
    const key = `states.${code}` as 'states.08';
    return t.has(key) ? t(key) : code;
  };
  const site =
    kit.site === null
      ? []
      : [
          kit.site.village,
          [kit.site.district, kit.site.pin].filter(Boolean).join(' '),
          state(kit.site.stateCode),
        ].filter((line): line is string => line !== null && line !== '');
  // What the records lack is the office's to see before the kit is made (`handoverKitPaperGaps()`), never
  // the customer's: a date not recorded stays blank, and a certificate not filed leaves no page.
  const warranties = warrantyRows(kit.serials);
  const dated = warranties.some((row) => row.startsOn !== null || row.endsOn !== null);
  const day = (value: string | null) => (value === null ? '' : formatDate(value));
  const certificates = print.certificates.filter((c) => c.pages !== null && c.pages.length > 0);
  const certificateName = (key: HandoverKitCertificate['requirementKey']) =>
    t(`handoverKit.certificates.${key}`);
  const holds = [
    ...(warranties.length === 0 ? [] : [t('handoverKit.holds.warranty')]),
    ...(kit.items.length === 0 ? [] : [t('handoverKit.holds.items')]),
    ...certificates.map((c) => certificateName(c.requirementKey)),
  ];
  const title = t('handoverKit.title');
  const body = html`${paperHead(
      {
        company,
        title,
        facts: [
          [t('handoverKit.project'), kit.projectNo],
          [t('paper.order'), kit.soNo],
        ],
      },
      t,
    )}
    ${answerBand([
      answer(t('handoverKit.customer'), kit.customerName, site),
      answer(t('handoverKit.handedOver'), formatDate(kit.handedOverAt)),
      ...(kit.cmc === null
        ? []
        : [
            answer(
              t('handoverKit.cmcTitle'),
              t('handoverKit.cmcUntil', { end: formatDate(kit.cmc.endsOn) }),
              [
                datesUnbroken(
                  t('handoverKit.cmc', {
                    company: company.brandName,
                    start: formatDate(kit.cmc.startsOn),
                    end: formatDate(kit.cmc.endsOn),
                  }),
                ),
              ],
            ),
          ]),
    ])}
    ${
      holds.length === 0
        ? ''
        : html`<h3>${t('handoverKit.holdsTitle')}</h3>
            <ul class="holds">
              ${holds.map((what) => html`<li>${what}</li>`)}
            </ul>`
    }
    <h3>${t('handoverKit.warrantyTitle')}</h3>
    ${
      warranties.length === 0
        ? html`<p>${t('handoverKit.noSerials')}</p>`
        : linesTable(
            [
              t('handoverKit.columns.product'),
              t('handoverKit.columns.serials'),
              ...(dated
                ? [{ num: t('handoverKit.columns.from') }, { num: t('handoverKit.columns.until') }]
                : []),
            ],
            warranties.map(
              (row) =>
                html`<tr class="${row.serials.length > ROW_BREAKS_OVER ? 'long' : ''}">
                  <td class="product">${row.itemName}</td>
                  <td class="serials">${unbroken(row.serials)}</td>
                  ${
                    dated
                      ? html`<td class="num">${day(row.startsOn)}</td>
                          <td class="num">${day(row.endsOn)}</td>`
                      : ''
                  }
                </tr>`,
            ),
          )
    }
    ${warranties.length === 0 ? '' : whomToCall(company, t)}
    ${
      kit.items.length === 0
        ? ''
        : html`<h3>${t('handoverKit.itemsTitle')}</h3>
            ${linesTable(
              [t('paper.columns.item'), { num: t('paper.columns.quantity') }],
              kit.items.map(
                (item) =>
                  html`<tr>
                    <td>${item.name}</td>
                    <td class="num">${plainQty(item.qty)} ${t(`quote.units.${item.unit}`)}</td>
                  </tr>`,
              ),
            )}`
    }
    ${certificates.map(
      (c) =>
        html`<section class="certificate">
          <h3>${certificateName(c.requirementKey)}</h3>
          ${(c.pages ?? []).map(
            (image) =>
              html`<img src="${imageSource(image)}" alt="${certificateName(c.requirementKey)}" />`,
          )}
        </section>`,
    )}`;
  return paperDocument({
    title: `${title} ${kit.projectNo}`,
    css,
    body,
    foot: footWords({ company, paper: title, number: kit.projectNo, printedOn }, t),
  });
}
