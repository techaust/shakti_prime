// A4 purchase order (docs/03-roadmap-appendix/phase3.md §7.2), made of the parts every paper shares
// (`paper.ts`), on the buying company's letterhead without its bank account: where to deliver, by when
// and whom to ask stand first; then the vendor, the lines, the note written on the order for the
// vendor and, for a reader of supplier rates only, the rates, amounts and totals. Every amount arrives
// computed by the domain (the order's rates and the tax engine); this only places them. An order
// prints from its approval on, dated the day it was approved, in the name of who approved it; its
// cancelled version says so where the answers stood. Only the render worker prints it (ADR 0009),
// into the order's stored PDF.
import {
  PO_PDF_CANCELLED,
  purchaseOrderPdfVersion,
  type PurchaseOrderPdfVersion,
} from '@shakti/contracts';
import type { PurchaseOrderPrintData } from '@shakti/domain';
import { formatRate } from '../screens/procurement';
import { addressLine, type CompanyPrint } from './company';
import { printCopy } from './copy';
import { formatAmount, formatDate } from './format';
import { html } from './html';
import {
  answer,
  answerBand,
  cancelledBox,
  cancelledWords,
  companySigns,
  footWords,
  linesTable,
  paperDocument,
  paperHead,
  signingBlock,
  totalsTable,
  type PrintDocument,
} from './paper';

const css = `
.whom.three{display:grid;grid-template-columns:minmax(200px,1fr) minmax(0,1fr) minmax(130px,auto);}
.whom.three>div{max-width:none;}
.note{white-space:pre-line;overflow-wrap:anywhere;}
.sum .aside{margin-top:0;}
.sum .note+.aside,.sum .aside+.note{margin-top:10px;}
`;

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/** A rate of four decimals as the sheet shows it (`formatRate`), in a column of plain amounts. */
const rateText = (rate: string) => formatRate(rate).replace('₹', '');

/**
 * The PDF of a purchase order, with rates and totals only when the order carries them; the
 * company as the print loader read it (`loadCompanyLetterhead`). Only an order that prints
 * (`purchaseOrderPdfVersion`): a draft or an order never approved is refused, and so is the
 * cancelled version of an order not cancelled. `version` is the one the order prints now unless
 * named: version 1 is the order as approved, even once cancelled; version 2 is marked cancelled.
 */
export function renderPurchaseOrder(
  data: PurchaseOrderPrintData,
  company: CompanyPrint,
  printedOn: string,
  version?: PurchaseOrderPdfVersion,
): PrintDocument {
  const t = printCopy();
  const { order, vendor } = data;
  const approvedAt = order.approvedAt;
  const current = purchaseOrderPdfVersion(order.state, approvedAt);
  if (approvedAt === null || current === undefined) {
    throw new RangeError('a purchase order prints from its approval on');
  }
  if (version === PO_PDF_CANCELLED && current !== PO_PDF_CANCELLED) {
    throw new RangeError('only a cancelled order prints marked cancelled');
  }
  const cancelled = (version ?? current) === PO_PDF_CANCELLED;
  const rated = 'totals' in order ? order : undefined;
  const states = (code: string) => {
    const key = `states.${code}` as 'states.08';
    return t.has(key) ? t('purchaseOrder.state', { state: t(key), code }) : code;
  };
  const totals = rated?.totals ?? null;
  const place = html`<div>
    <p class="label">${t('purchaseOrder.deliverTo')}</p>
    <p><strong>${order.hubName}</strong></p>
    ${data.hub.addressLines.length === 0 ? '' : html`<p>${addressLine(data.hub.addressLines)}</p>`}
    ${
      order.expectedAt === null
        ? ''
        : html`<p>${t('purchaseOrder.expected')} ${formatDate(order.expectedAt)}</p>`
    }
  </div>`;
  const answers = answerBand([
    answer(
      t('purchaseOrder.deliverTo'),
      order.hubName,
      data.hub.addressLines.length === 0 ? [] : [addressLine(data.hub.addressLines)],
    ),
    ...(order.expectedAt === null
      ? []
      : [answer(t('purchaseOrder.expected'), formatDate(order.expectedAt))]),
    answer(
      t('purchaseOrder.ask'),
      order.approvedByName ?? company.brandName,
      company.phone === null ? [] : [company.phone],
    ),
  ]);
  const ending = html`<div class="sum">
    <div>
      ${
        rated === undefined
          ? html`<p class="aside">${t('purchaseOrder.ratesWithheld')}</p>`
          : totals === null
            ? html`<p class="aside">${t('purchaseOrder.totalsWaiting')}</p>`
            : ''
      }
      ${
        order.notes === null || order.notes.trim() === ''
          ? ''
          : html`<p class="note"><strong>${t('purchaseOrder.note')}</strong>: ${order.notes}</p>`
      }
    </div>
    <div>
      ${
        totals === null
          ? ''
          : totalsTable(
              {
                taxable: totals.subtotal,
                taxes:
                  totals.igst === '0.00'
                    ? [
                        { tax: 'CGST', amount: totals.cgst },
                        { tax: 'SGST', amount: totals.sgst },
                      ]
                    : [{ tax: 'IGST', amount: totals.igst }],
                rounding: totals.roundOff,
                total: totals.grandTotal,
              },
              t,
            )
      }
      ${signingBlock([companySigns(company, order.approvedByName, t)])}
    </div>
  </div>`;
  const title = t('purchaseOrder.title');
  const body = html`${paperHead(
      {
        company,
        title,
        facts: [
          [t('paper.number'), order.poNo],
          [t('paper.date'), formatDate(approvedAt)],
        ],
      },
      t,
    )}
    ${cancelled ? cancelledBox(data.cancelledAt, t('purchaseOrder.cancelledNote'), t) : answers}
    <section class="${cancelled ? 'whom three' : 'whom'}">
      <div>
        <p class="label">${t('purchaseOrder.to')}</p>
        <p><strong>${vendor.name}</strong></p>
        ${vendor.addressLines.map((line) => html`<p>${line}</p>`)}
        ${vendor.gstin === null ? '' : html`<p>${t('company.gstin')}: ${vendor.gstin}</p>`}
      </div>
      ${cancelled ? place : ''}
      <div>
        <p class="label">${t('paper.placeOfSupply')}</p>
        <p>${states(order.placeOfSupplyStateCode)}</p>
      </div>
    </section>
    ${linesTable(
      [
        t('paper.columns.position'),
        t('paper.columns.item'),
        t('paper.columns.hsn'),
        { num: t('paper.columns.quantity') },
        ...(rated === undefined ? [] : [{ num: t('paper.columns.rate') }]),
        { num: t('paper.columns.gst') },
        ...(rated === undefined ? [] : [{ num: t('paper.columns.beforeGst') }]),
      ],
      order.lines.map((line, index) => {
        const rate = rated?.lines.find((l) => l.id === line.id);
        return html`<tr>
          <td class="num no">${index + 1}</td>
          <td>
            ${line.itemName}
            <div class="detail">${line.sku}</div>
          </td>
          <td class="code">${line.hsn}</td>
          <td class="num">
            ${plainQty(line.qty)} ${t(`quote.units.${line.purchaseUnit}` as 'quote.units.nos')}
          </td>
          ${
            rated === undefined
              ? ''
              : html`<td class="num">${rate?.unitRate == null ? '' : rateText(rate.unitRate)}</td>`
          }
          <td class="num">
            ${line.taxRatePct === null ? '' : t('quote.gstRate', { rate: Number(line.taxRatePct) })}
          </td>
          ${
            rated === undefined
              ? ''
              : html`<td class="num">${rate?.amount == null ? '' : formatAmount(rate.amount)}</td>`
          }
        </tr>`;
      }),
      ending,
    )}`;
  return paperDocument({
    title: `${title} ${order.poNo}`,
    css,
    body,
    foot: footWords({ company, paper: title, number: order.poNo, printedOn }, t),
    ...(cancelled ? { cancelled: cancelledWords(data.cancelledAt, t) } : {}),
  });
}
