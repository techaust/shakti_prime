// A4 quotation (BLUEPRINT §8 quotes, docs/08-design-system.md §6 Print templates), made of the
// parts every paper shares (`paper.ts`): what it costs with GST, until when the prices hold and
// whom to ask stand first; then the lines, the tax for each rate, the total in words, the bank
// account and the terms, and room for the company and for the customer to sign.
// Every amount arrives already computed by the domain (Price Master snapshot and the tax
// engine); this template only formats and places them.
import { bankBlock, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatAmount, formatDate } from './format';
import { html, trusted, type Html } from './html';
import {
  answer,
  companySigns,
  footWords,
  forWhom,
  largeRupees,
  linesTable,
  paperDocument,
  paperHead,
  signingBlock,
  taxRatesTable,
  totalInWords,
  totalsTable,
  type PrintDocument,
  type TaxRatePrint,
  type TotalsPrint,
} from './paper';
import { qrSvg } from './qr';
import type { TemplateOptions } from './styles';

export { MARGIN, type PrintDocument } from './paper';

export interface QuoteLinePrint {
  description: string;
  /** A second line under the item, such as the pump head or the panel make. */
  detail?: string;
  hsn: string;
  quantity: string;
  unit: string;
  /** Money strings from the quote DTO. */
  rate: string;
  gstRate: string;
  amount: string;
}

/** The totals of a quotation or a proforma, with the total written out. */
export interface QuoteTotalsPrint extends TotalsPrint {
  totalInWords: string;
}

export interface QuotePrint {
  /** The selling company, as the print loader reads it for the quote's company. */
  company: CompanyPrint;
  number: string;
  /** Calendar dates, "YYYY-MM-DD". */
  date: string;
  validUntil: string;
  customer: {
    name: string;
    addressLines: string[];
    phone?: string;
    gstin?: string;
    placeOfSupply: string;
  };
  lines: QuoteLinePrint[];
  /** The tax of the lines for each GST rate. */
  taxRates: TaxRatePrint[];
  totals: QuoteTotalsPrint;
  terms: string[];
  preparedBy: string;
  /**
   * Where the QR code leads, for the customer to open the quotation online; no code is printed
   * without one (a quote has no page for customers before the WhatsApp dispatch of Phase 2).
   */
  link?: string;
}

const css = `
.closing{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-top:10px;}
.terms{display:flex;gap:12px;}
.terms .label{line-height:18px;flex:none;}
.terms ol{margin:0;padding-left:18px;}
.qr{text-align:center;}
.qr svg{width:24mm;height:24mm;display:block;margin:0 auto;}
.qr p{margin:4px 0 0;font-size:12px;line-height:16px;color:var(--text-muted);max-width:32mm;}
`;

/** The columns of a priced line, a quotation's and a proforma's alike. */
export function pricedColumns(t: PrintCopy) {
  return [
    t('paper.columns.position'),
    t('paper.columns.item'),
    t('paper.columns.hsn'),
    { num: t('paper.columns.quantity') },
    { num: t('paper.columns.rate') },
    { num: t('paper.columns.gst') },
    { num: t('paper.columns.beforeGst') },
  ];
}

/** One priced line of a quotation or a proforma (FN1). */
export function lineRow(line: QuoteLinePrint, index: number): Html {
  return html`<tr>
    <td class="num no">${index + 1}</td>
    <td>${line.description}${line.detail ? html`<div class="detail">${line.detail}</div>` : ''}</td>
    <td class="code">${line.hsn}</td>
    <td class="num">${line.quantity} ${line.unit}</td>
    <td class="num">${formatAmount(line.rate)}</td>
    <td class="num">${line.gstRate}</td>
    <td class="num">${formatAmount(line.amount)}</td>
  </tr>`;
}

export async function renderQuote(
  quote: QuotePrint,
  options: TemplateOptions = {},
): Promise<PrintDocument> {
  const t = printCopy();
  const { company } = quote;
  const title = t('quote.title');
  const qr = quote.link === undefined ? undefined : await qrSvg(quote.link);
  const total = largeRupees(quote.totals.total);
  const ending = html`<div class="sum">
      <div>
        ${taxRatesTable(quote.taxRates, quote.totals.taxes, t)}
        ${totalInWords(quote.totals.totalInWords, t)}
      </div>
      <div>${totalsTable(quote.totals, t)}</div>
    </div>
    ${bankBlock(company, t)}
    <div class="closing">
      <div class="terms">
        <p class="label">${t('quote.terms')}</p>
        ${
          quote.terms.length === 1
            ? html`<p>${quote.terms[0]}</p>`
            : html`<ol>
                ${quote.terms.map((term) => html`<li>${term}</li>`)}
              </ol>`
        }
      </div>
      ${
        qr === undefined
          ? ''
          : html`<div class="qr">
              ${trusted(qr)}
              <p>${t('quote.scan')}</p>
            </div>`
      }
    </div>
    ${signingBlock([
      companySigns(company, quote.preparedBy, t),
      {
        heading: t('paper.sign.accepted'),
        rows: [
          { label: t('paper.sign.signature'), tall: true },
          { label: t('paper.sign.name'), half: true },
          { label: t('paper.sign.date'), half: true },
        ],
      },
    ])}`;
  const body = html`${paperHead(
      {
        company,
        title,
        facts: [
          [t('paper.number'), quote.number],
          [t('paper.date'), formatDate(quote.date)],
        ],
      },
      t,
    )}
    <section class="band money">
      <div>
        <p class="label">${t('quote.totalWithGst')}</p>
        <strong class="value ${total.size}">${total.text}</strong>
      </div>
      <div>
        <p class="label">${t('quote.pricesHold')}</p>
        <strong class="value large">${formatDate(quote.validUntil)}</strong>
      </div>
      ${answer(
        t('quote.ask'),
        quote.preparedBy === '' ? company.brandName : quote.preparedBy,
        company.phone === null ? [] : [company.phone],
      )}
    </section>
    ${forWhom(quote.customer, quote.customer.placeOfSupply, t)}
    ${linesTable(pricedColumns(t), quote.lines.map(lineRow), ending)}`;
  return paperDocument(
    {
      title: `${title} ${quote.number}`,
      css,
      body,
      foot: footWords({ company, paper: title, number: quote.number }, t),
    },
    options,
  );
}
