// A4 proforma invoice (docs/03-roadmap-appendix/phase5.md §6.1, question 3 (a)), made of the parts
// every paper shares (`paper.ts`): what to pay now and how stand together at the top, with a code to
// pay by UPI; then the order's lines, the tax for each rate, the payments and the totals. Nothing is
// asked for before it is due, and a cancelled proforma says so in the same place and shows nowhere to
// pay. Every amount arrives as the proforma holds it, or added up by the domain (`proformaAsk`,
// `taxByRate`); this template only formats and places them.
import type { ProformaAsk } from '@shakti/domain';
import { bankPairs, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatAmount, formatDate } from './format';
import { html, trusted, type Html } from './html';
import {
  cancelledBox,
  cancelledWords,
  companySigns,
  footWords,
  forWhom,
  largeRupees,
  linesTable,
  paperDocument,
  paperHead,
  phoneInWords,
  signingBlock,
  taxRatesTable,
  totalInWords,
  totalsTable,
  type PrintDocument,
  type TaxRatePrint,
} from './paper';
import { qrSvg } from './qr';
import {
  lineRow,
  pricedColumns,
  type QuoteLinePrint,
  type QuoteTotalsPrint,
} from './quote-template';
import type { TemplateOptions } from './styles';

export interface ProformaPaymentPrint {
  label: string;
  /** When it is due, in words. */
  due: string;
  amount: string;
}

export interface ProformaPrint {
  company: CompanyPrint;
  /** The company's UPI ID, printed for payment; null when none is recorded. */
  upiId: string | null;
  number: string;
  /** Calendar date, "YYYY-MM-DD". */
  date: string;
  orderNumber: string;
  /** What its reader is to pay, as the domain works it out, and the day that was true. */
  ask: ProformaAsk;
  asOn: string;
  /** The calendar date it was cancelled. */
  cancelledOn: string | null;
  /** The link the code to pay by UPI carries; null when nothing is due now or no UPI ID is recorded. */
  payLink: string | null;
  customer: {
    name: string;
    addressLines: string[];
    gstin?: string;
    placeOfSupply: string;
  };
  lines: QuoteLinePrint[];
  /** The tax of the lines for each GST rate. */
  taxRates: TaxRatePrint[];
  totals: QuoteTotalsPrint;
  payments: ProformaPaymentPrint[];
  /** A payment was waived, so the payments listed come to less than the total. */
  restNotAsked: boolean;
  preparedBy: string;
}

const css = `
.pay{display:flex;gap:16px;margin-top:14px;padding:14px 18px;border:2px solid var(--text);border-radius:8px;break-inside:avoid;}
.pay .what{flex:0 0 206px;overflow-wrap:anywhere;}
.pay .where{flex:1 1 0;min-width:0;}
.pay .value{display:block;font-weight:590;font-size:32px;line-height:40px;letter-spacing:-0.022em;white-space:nowrap;}
.pay .value.fitted{font-size:20px;}
.pay .value.said{font-size:22px;line-height:30px;white-space:normal;}
.pay .what p+p,.pay .value+p{margin-top:4px;}
.pay dl{margin:2px 0 0;display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;}
.pay dt{color:var(--text-muted);}
.pay dd{margin:0;font-weight:510;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
.pay .code{flex:0 0 126px;text-align:center;}
.pay .code svg{width:104px;height:104px;display:block;margin:0 auto;}
.pay .code p{margin-top:4px;font-size:12px;line-height:16px;overflow-wrap:anywhere;}
.schedule{margin-top:10px;}
.rest{margin-top:4px;}
.last{margin-top:10px;}
`;

/** What the box at the top says at its left: what to pay, or that nothing is to be paid now. */
function whatToPay(proforma: ProformaPrint, t: PrintCopy): Html {
  const { ask } = proforma;
  const reference = html`<p>${t('proforma.noteReference', { number: proforma.number })}</p>`;
  if (ask.kind === 'now' || ask.kind === 'total') {
    const amount = largeRupees(ask.amount);
    const label =
      ask.kind === 'total'
        ? t('proforma.pay.total')
        : ask.positions.length > 1
          ? t('proforma.pay.several', { count: ask.positions.length, of: ask.of })
          : t('proforma.pay.now', { position: ask.positions[0] ?? 1, of: ask.of });
    return html`<p class="label">${label}</p>
      <strong class="value ${amount.size}">${amount.text}</strong>
      ${
        ask.kind === 'total'
          ? ''
          : html`<p>${t('proforma.pay.asOn', { date: formatDate(proforma.asOn) })}</p>
              ${
                /^0+\.00$/.test(ask.received)
                  ? ''
                  : html`<p>
                      ${t('proforma.pay.received', { amount: largeRupees(ask.received).text })}
                    </p>`
              }`
      }
      ${reference}`;
  }
  const next = ask.kind === 'next' ? proforma.payments[ask.position - 1] : undefined;
  return html`<strong class="value said">${t('proforma.pay.nothing')}</strong>
    <p>${t('proforma.pay.asOn', { date: formatDate(proforma.asOn) })}</p>
    ${
      ask.kind === 'next'
        ? html`<p>
              ${t('proforma.pay.next', { position: ask.position, of: ask.of })}
              <strong>${largeRupees(ask.amount).text}</strong>
            </p>
            ${next === undefined ? '' : html`<p>${next.due}</p>`}`
        : ask.kind === 'loan'
          ? html`<p>
              ${t('proforma.pay.loan', { position: ask.position, of: ask.of, loan: ask.until })}
            </p>`
          : html`<p>${t('proforma.pay.settled')}</p>`
    }`;
}

/** The box at the top: what to pay now and how, or that the proforma is cancelled. */
async function payBox(proforma: ProformaPrint, t: PrintCopy): Promise<Html> {
  const { ask, company, upiId } = proforma;
  if (ask.kind === 'cancelled') {
    return cancelledBox(
      proforma.cancelledOn,
      company.phone === null
        ? t('proforma.cancelledNote', { company: company.brandName })
        : t('proforma.cancelledCall', {
            company: company.brandName,
            phone: phoneInWords(company.phone),
          }),
      t,
    );
  }
  const code =
    ask.kind === 'now' && upiId !== null && proforma.payLink !== null
      ? await qrSvg(proforma.payLink)
      : undefined;
  const where: [string, string][] = [
    ...bankPairs(company, t),
    ...(upiId === null || code !== undefined
      ? []
      : [[t('proforma.upi'), upiId] as [string, string]]),
  ];
  // With nothing due the UPI ID still stands, for who wants to pay early, under words that ask for
  // nothing.
  const asks = ask.kind === 'now' || ask.kind === 'total';
  return html`<section class="pay">
    <div class="what">${whatToPay(proforma, t)}</div>
    ${
      where.length === 0
        ? ''
        : html`<div class="where">
            <p class="label">
              ${
                company.bank !== null
                  ? t('company.bankHeading')
                  : t(asks ? 'proforma.payHeading' : 'proforma.upiHeading')
              }
            </p>
            <dl>
              ${where.map(
                ([label, value]) =>
                  html`<dt>${label}</dt>
                    <dd>${value}</dd>`,
              )}
            </dl>
          </div>`
    }
    ${
      code === undefined || upiId === null
        ? ''
        : html`<div class="code">
            ${trusted(code)}
            <p>${t(company.bank === null ? 'proforma.scan' : 'proforma.scanOr')}<br />${upiId}</p>
          </div>`
    }
  </section>`;
}

/** The order's payments; the ones that are due now stand out. */
function paymentsTable(proforma: ProformaPrint, t: PrintCopy): Html | '' {
  if (proforma.payments.length === 0) return '';
  const due = proforma.ask.kind === 'now' ? proforma.ask.positions : [];
  return html`<table class="small schedule">
      <thead>
        <tr>
          <th>${t('proforma.scheduleColumns.payment')}</th>
          <th>${t('proforma.scheduleColumns.due')}</th>
          <th class="num">${t('proforma.scheduleColumns.amount')}</th>
        </tr>
      </thead>
      <tbody>
        ${proforma.payments.map(
          (payment, index) =>
            html`<tr class="${due.includes(index + 1) ? 'on' : ''}">
              <td>${t('proforma.payment', { position: index + 1, label: payment.label })}</td>
              <td>${payment.due}</td>
              <td class="num">${formatAmount(payment.amount)}</td>
            </tr>`,
        )}
      </tbody>
    </table>
    ${proforma.restNotAsked ? html`<p class="rest">${t('proforma.notAsked')}</p>` : ''}`;
}

export async function renderProforma(
  proforma: ProformaPrint,
  options: TemplateOptions = {},
): Promise<PrintDocument> {
  const t = printCopy();
  const { company } = proforma;
  const title = t('proforma.title');
  // It says that it asks for payment only when it does.
  const note = {
    now: t('proforma.note'),
    total: t('proforma.note'),
    next: t('proforma.noteNothingDue'),
    loan: t('proforma.noteNothingDue'),
    settled: t('proforma.noteNothingDue'),
    cancelled: '',
  }[proforma.ask.kind];
  const ending = html`<div class="sum">
    <div>
      ${taxRatesTable(proforma.taxRates, proforma.totals.taxes, t)} ${paymentsTable(proforma, t)}
      ${totalInWords(proforma.totals.totalInWords, t)}
      ${note === '' ? '' : html`<p class="last">${note}</p>`}
    </div>
    <div>
      ${totalsTable(proforma.totals, t)}
      ${signingBlock([companySigns(company, proforma.preparedBy, t)])}
    </div>
  </div>`;
  const body = html`${paperHead(
    {
      company,
      title,
      facts: [
        [t('paper.number'), proforma.number],
        [t('paper.date'), formatDate(proforma.date)],
        [t('paper.order'), proforma.orderNumber],
      ],
    },
    t,
  )}
  ${await payBox(proforma, t)} ${forWhom(proforma.customer, proforma.customer.placeOfSupply, t)}
  ${linesTable(pricedColumns(t), proforma.lines.map(lineRow), ending)}`;
  return paperDocument(
    {
      title: `${title} ${proforma.number}`,
      css,
      body,
      foot: footWords({ company, paper: title, number: proforma.number }, t),
      ...(proforma.ask.kind === 'cancelled'
        ? { cancelled: cancelledWords(proforma.cancelledOn, t) }
        : {}),
    },
    options,
  );
}
