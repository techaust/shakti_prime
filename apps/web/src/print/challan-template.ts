// A4 delivery challan (docs/03-roadmap-appendix/phase3.md §8.1): the selling company's letterhead
// strip, logo and block (the print loader's, as the quote's), the hub the goods leave from with its
// address (or are collected at), the customer and site, the vehicle, the driver and the e-way bill, and the lines by order line with their quantities, HSN, serials and
// value with GST (a challan for supply carries it); a kit is the order's one kit line with its value,
// its components under it without values. A transfer between the company's hubs prints the two hubs
// with their addresses and no value, which would be a cost. Light theme, 15 mm side margins, Inter embedded. Every amount
// arrives computed by the domain; this only places it. Only the render worker prints it (ADR 0009).
import type { ChallanForPrint } from '@shakti/contracts';
import { companyBlock, companyCss, letterheadStrip, type CompanyPrint } from './company';
import { printCopy } from './copy';
import { formatAmount, formatDate, formatRupees } from './format';
import { html, trusted, type Html } from './html';
import type { PrintDocument } from './quote-template';
import { baseCss, interFontFaces, lightColor } from './styles';

const MARGIN = { top: '15mm', right: '15mm', bottom: '18mm', left: '15mm' };

const css = `
.letterhead{display:flex;justify-content:space-between;gap:24px;padding-bottom:12px;border-bottom:2px solid var(--accent);}
.meta{text-align:right;}
.meta h2{font-size:16px;line-height:24px;color:var(--accent-text);}
.meta dl{margin:4px 0 0;display:grid;grid-template-columns:auto auto;gap:0 12px;justify-content:end;}
.meta dt{color:var(--text-muted);}
.meta dd{margin:0;font-weight:510;font-variant-numeric:tabular-nums;}
.party{margin:14px 0 12px;padding:10px 12px;background:var(--surface-2);border-radius:6px;display:flex;justify-content:space-between;gap:24px;}
.party p{margin:0;}
.party .label{color:var(--text-muted);font-size:12px;line-height:16px;}
.party strong{font-weight:590;}
table.lines{width:100%;border-collapse:collapse;}
table.lines thead{display:table-header-group;}
table.lines th{font-weight:510;font-size:12px;line-height:16px;color:var(--text-muted);text-align:left;padding:6px;border-bottom:1px solid var(--border-strong);background:var(--surface-2);}
table.lines th.num{text-align:right;}
table.lines td{padding:6px;border-bottom:1px solid var(--border);vertical-align:top;}
table.lines tr{break-inside:avoid;}
table.lines tr.part td{border-bottom:0;padding-top:2px;padding-bottom:2px;}
table.lines tr.part td.item{padding-left:22px;}
table.lines .detail{color:var(--text-muted);font-size:12px;line-height:16px;}
table.totals{border-collapse:collapse;min-width:260px;margin:12px 0 0 auto;break-inside:avoid;}
table.totals td{padding:3px 6px;}
table.totals tr.total td{border-top:1px solid var(--border-strong);font-weight:590;font-size:14px;line-height:20px;padding-top:6px;}
.note{margin-top:12px;color:var(--text-muted);}
.sign{margin-top:28px;display:flex;justify-content:space-between;gap:24px;break-inside:avoid;}
.sign p{margin:0;}
.sign .for{font-weight:590;}
`;

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/** A site's address lines: the street, the village and the district. */
function siteLines(site: ChallanForPrint['site']): string[] {
  if (site === null) return [];
  const join = (parts: (string | null)[]) =>
    parts.filter((p): p is string => p !== null && p !== '').join(', ');
  return [
    join([site.address]),
    join([site.village, site.tehsil]),
    join([site.district, site.pin]),
  ].filter((line) => line !== '');
}

/** A hub of the challan: where the goods left from, or go to in a transfer. */
function hubBlock(label: string, hub: ChallanForPrint['fromHub']): Html {
  const address = [hub.address, hub.pin].filter((p): p is string => p !== null && p !== '');
  return html`<div>
    <p class="label">${label}</p>
    <p><strong>${hub.name}</strong></p>
    ${address.length === 0 ? '' : html`<p>${address.join(', ')}</p>`}
    <p>${hub.code}</p>
  </div>`;
}

/**
 * The PDF of a delivery challan; the company as the print loader read it (`loadCompanyPrint`,
 * without the bank account, which a challan does not carry).
 */
export function renderChallan(
  data: ChallanForPrint,
  company: CompanyPrint,
  printedOn: string,
): PrintDocument {
  const t = printCopy();
  const transfer = data.kind === 'transfer';
  const title = transfer ? t('challan.titleTransfer') : t('challan.title');
  const unit = (code: string) => {
    const key = `quote.units.${code}` as 'quote.units.nos';
    return t.has(key) ? t(key) : code;
  };
  const state = (code: string | null) => {
    if (code === null) return '';
    const key = `states.${code}` as 'states.08';
    return t.has(key) ? t('challan.state', { state: t(key), code }) : code;
  };
  const serials = (list: readonly string[]) =>
    list.length === 0
      ? ''
      : html`<div class="detail">${t('challan.serials', { serials: list.join(', ') })}</div>`;
  const page = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <title>${title} ${data.challanNo}</title>
        <style>
          ${trusted(baseCss())}${trusted(companyCss)}${trusted(css)}
        </style>
      </head>
      <body>
        ${letterheadStrip(company)}
        <header class="letterhead">
          ${companyBlock(company, t)}
          <div class="meta">
            <h2>${title}</h2>
            <dl>
              <dt>${t('challan.number')}</dt>
              <dd>${data.challanNo}</dd>
              <dt>${t('challan.date')}</dt>
              <dd>${formatDate(data.createdAt)}</dd>
              ${
                data.soNo === null
                  ? ''
                  : html`<dt>${t('challan.order')}</dt>
                      <dd>${data.soNo}</dd>`
              }
              <dt>${t('challan.dispatch')}</dt>
              <dd>${data.dispatchNo}</dd>
            </dl>
          </div>
        </header>
        <section class="party">
          ${hubBlock(data.kind === 'collect' ? t('challan.collect') : t('challan.from'), data.fromHub)}
          ${
            transfer
              ? data.toHub === null
                ? ''
                : hubBlock(t('challan.transferTo'), data.toHub)
              : html`<div>
                  <p class="label">
                    ${data.kind === 'collect' ? t('challan.collectedBy') : t('challan.to')}
                  </p>
                  <p><strong>${data.customerName ?? ''}</strong></p>
                  ${siteLines(data.site).map((line) => html`<p>${line}</p>`)}
                  ${
                    data.customerGstin === null
                      ? ''
                      : html`<p>${t('challan.gstin')}: ${data.customerGstin}</p>`
                  }
                  ${
                    data.placeOfSupplyState === null
                      ? ''
                      : html`<p>
                          ${t('challan.placeOfSupply')}: ${state(data.placeOfSupplyState)}
                        </p>`
                  }
                </div>`
          }
          <div>
            ${
              data.vehicleNo === null
                ? ''
                : html`<p class="label">${t('challan.vehicle')}</p>
                    <p><strong>${data.vehicleNo}</strong></p>`
            }
            ${
              data.driverName === null
                ? ''
                : html`<p>${t('challan.driver')}: ${data.driverName}</p>`
            }
            ${
              data.ewayBillNo === null
                ? ''
                : html`<p>${t('challan.ewayBill')}: ${data.ewayBillNo}</p>`
            }
            ${data.packages === 0 ? '' : html`<p>${t('challan.packages')}: ${data.packages}</p>`}
          </div>
        </section>
        <table class="lines">
          <thead>
            <tr>
              <th class="num">${t('challan.columns.position')}</th>
              <th>${t('challan.columns.item')}</th>
              <th>${t('challan.columns.hsn')}</th>
              <th class="num">${t('challan.columns.quantity')}</th>
              ${transfer ? '' : html`<th class="num">${t('challan.columns.value')}</th>`}
            </tr>
          </thead>
          <tbody>
            ${data.lines.map(
              (line, index) =>
                html`<tr>
                    <td class="num">${index + 1}</td>
                    <td class="item">
                      ${line.description}
                      <div class="detail">${line.sku}</div>
                      ${serials(line.serials)}
                    </td>
                    <td>${line.hsn ?? ''}</td>
                    <td class="num">${plainQty(line.qty)} ${unit(line.unit)}</td>
                    ${
                      transfer
                        ? ''
                        : html`<td class="num">
                            ${line.value === null ? '' : formatAmount(line.value)}
                          </td>`
                    }
                  </tr>
                  ${line.components.map(
                    (part) =>
                      html`<tr class="part">
                        <td></td>
                        <td class="item">
                          ${part.description}
                          <div class="detail">${t('challan.kitPart')} · ${part.sku}</div>
                          ${serials(part.serials)}
                        </td>
                        <td></td>
                        <td class="num">${plainQty(part.qty)} ${unit(part.unit)}</td>
                        ${transfer ? '' : html`<td></td>`}
                      </tr>`,
                  )}`,
            )}
          </tbody>
        </table>
        ${
          transfer
            ? html`<p class="note">${t('challan.transferNote')}</p>`
            : data.consignmentValue === null
              ? ''
              : html`<table class="totals">
                  <tr class="total">
                    <td>${t('challan.total')}</td>
                    <td class="num">${formatRupees(data.consignmentValue)}</td>
                  </tr>
                </table>`
        }
        <section class="sign">
          <p>${t('challan.received')}</p>
          <p class="for">${t('quote.signatory', { entity: company.legalName })}</p>
        </section>
      </body>
    </html>`;
  const footer = html`<div
    style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;font-family:Inter,system-ui,sans-serif;font-size:8pt;color:${lightColor('text-muted')};"
  >
    <style>
      ${trusted(interFontFaces().split('\n')[0] ?? '')}
    </style>
    <span
      >${company.brandName} · ${data.challanNo} ·
      ${t('challan.printed', { date: formatDate(printedOn) })}</span
    >
  </div>`.value;
  return {
    html: page.value,
    options: {
      format: 'A4',
      margin: MARGIN,
      headerTemplate: '<span></span>',
      footerTemplate: footer,
    },
  };
}
