// A4 delivery challan (docs/03-roadmap-appendix/phase3.md §8.1), made of the parts every paper
// shares (`paper.ts`), on the company's letterhead without the bank account: the hub the goods
// leave from (or are collected from), where they go, and the vehicle, the driver, the e-way bill and
// the packages stand first, each with a line to write on while it is not recorded, because the
// challan is printed once and an e-way bill may be recorded after it; then the lines by order line
// with their quantities, HSN, serials and value with GST (a challan for supply carries it), a kit's
// parts under it, each at its own value; a part of a kit that has none says what the kit is worth,
// and then no total is printed, since it would count goods that are not there; and room for whoever hands over and whoever receives to sign. A
// transfer between the company's hubs prints the two hubs and no value, which would be a cost. Every
// amount arrives computed by the domain; this only places it. Only the render worker prints it
// (ADR 0009).
import type { ChallanForPrint } from '@shakti/contracts';
import { addressLine, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatAmount, formatDate } from './format';
import { html, type Html } from './html';
import {
  answer,
  answerBand,
  cancelledBox,
  cancelledWords,
  footWords,
  linesTable,
  pairs,
  paperDocument,
  paperHead,
  signingBlock,
  totalAlone,
  unbroken,
  type Pair,
  type PrintDocument,
} from './paper';

const css = `
ul.parts{list-style:none;margin:4px 0 1px;padding:0 0 0 12px;border-left:2px solid var(--border);}
ul.parts li{font-size:12px;line-height:16px;color:var(--text-muted);padding:1px 0;}
ul.parts .part{display:flex;justify-content:space-between;gap:16px;}
ul.parts .part span+span{white-space:nowrap;}
`;

/** A stored quantity as printed: `5.000` becomes `5`. */
const plainQty = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/** A site's address lines: the street, the village and the district. */
function siteLines(site: ChallanForPrint['site']): string[] {
  if (site === null) return [];
  const join = (parts: (string | null)[]) =>
    addressLine(parts.filter((p): p is string => p !== null && p !== ''));
  return [
    join([site.address]),
    join([site.village, site.tehsil]),
    join([site.district, site.pin]),
  ].filter((line) => line !== '');
}

/** A hub of the challan: where the goods left from, or go to in a transfer. */
function hubAnswer(label: string, hub: ChallanForPrint['fromHub'], t: PrintCopy): Html {
  const address = [hub.address, hub.pin].filter((p): p is string => p !== null && p !== '');
  return answer(
    label,
    t('challan.hub', { name: hub.name, code: hub.code }),
    address.length === 0 ? [] : [addressLine(address)],
  );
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
  const collected = data.kind === 'collect';
  const title = transfer ? t('challan.titleTransfer') : t('challan.title');
  const unit = (code: string) => {
    const key = `quote.units.${code}` as 'quote.units.nos';
    return t.has(key) ? t(key) : code;
  };
  const state = (code: string) => {
    const key = `states.${code}` as 'states.08';
    return t.has(key) ? t('challan.state', { state: t(key), code }) : code;
  };
  const serials = (list: readonly string[]) =>
    list.length === 0
      ? ''
      : html`<div class="detail">${t('challan.serials')} ${unbroken(list)}</div>`;
  const cancelled = data.state === 'cancelled';
  const facts: Pair[] = [
    [t('paper.number'), data.challanNo],
    [t('paper.date'), formatDate(data.createdAt)],
    ...(data.soNo === null ? [] : [[t('paper.order'), data.soNo] as const]),
    [t('challan.dispatch'), String(data.dispatchNo)],
  ];
  const to = transfer
    ? data.toHub === null
      ? []
      : [hubAnswer(t('challan.goesTo'), data.toHub, t)]
    : [
        answer(collected ? t('challan.collectedBy') : t('challan.to'), data.customerName ?? '', [
          ...siteLines(data.site),
          ...(data.customerGstin === null ? [] : [`${t('company.gstin')}: ${data.customerGstin}`]),
          ...(data.placeOfSupplyState === null
            ? []
            : [`${t('paper.placeOfSupply')}: ${state(data.placeOfSupplyState)}`]),
        ]),
      ];
  const lines = data.lines.map(
    (line, index) =>
      html`<tr>
        <td class="num no">${index + 1}</td>
        <td>
          ${line.description}
          <div class="detail">${line.sku}</div>
          ${serials(line.serials)}
          ${
            line.partOfValue === null
              ? ''
              : html`<div class="detail">
                  ${t('challan.partOfKit', { value: formatAmount(line.partOfValue) })}
                </div>`
          }
          ${
            line.components.length === 0
              ? ''
              : html`<div class="detail">${t('challan.kitParts')}</div>
                  <ul class="parts">
                    ${line.components.map(
                      (part) =>
                        html`<li>
                          <div class="part">
                            <span>${part.description}, ${part.sku}</span
                            ><span
                              >${
                                part.value === null
                                  ? `${plainQty(part.qty)} ${unit(part.unit)}`
                                  : t('challan.partValue', {
                                      quantity: `${plainQty(part.qty)} ${unit(part.unit)}`,
                                      value: formatAmount(part.value),
                                    })
                              }</span
                            >
                          </div>
                          ${serials(part.serials)}
                        </li>`,
                    )}
                  </ul>`
          }
        </td>
        <td class="code">${line.hsn ?? ''}</td>
        <td class="num">
          ${line.kit && line.qty === '0' ? t('challan.inPart') : `${plainQty(line.qty)} ${unit(line.unit)}`}
        </td>
        ${
          transfer
            ? ''
            : html`<td class="num">${line.value === null ? '' : formatAmount(line.value)}</td>`
        }
      </tr>`,
  );
  const ending = html`${
    transfer
      ? html`<p class="aside">${t('challan.transferNote')}</p>`
      : data.consignmentValue === null || data.lines.some((line) => line.partOfValue !== null)
        ? ''
        : totalAlone(t('challan.total'), data.consignmentValue)
  }
  ${signingBlock(
    [
      {
        heading: t('challan.sign.handedOver'),
        rows: [
          // Who hands over a collection is not recorded; the driver is who hands over the rest.
          { label: t('paper.sign.name'), value: collected ? null : data.driverName },
          { label: t('paper.sign.dateTime') },
          { label: t('paper.sign.signature'), tall: true },
        ],
      },
      {
        heading: t('challan.sign.received'),
        note: t('challan.sign.receivedNote'),
        rows: [
          { label: t('paper.sign.name') },
          { label: t('paper.sign.dateTime') },
          { label: t('challan.sign.missing'), tall: true },
          { label: t('paper.sign.signature'), tall: true },
        ],
      },
    ],
    'boxed',
  )}`;
  const body = html`${paperHead({ company, title, facts }, t)}
  ${cancelled ? cancelledBox(data.cancelledAt, t('challan.cancelledNote'), t) : ''}
  ${answerBand([
    hubAnswer(collected ? t('challan.collectedFrom') : t('challan.from'), data.fromHub, t),
    ...to,
    pairs([
      [t('challan.vehicle'), data.vehicleNo],
      [t('challan.driver'), data.driverName],
      [t('challan.ewayBill'), data.ewayBillNo],
      [t('challan.packages'), data.packages === 0 ? null : String(data.packages)],
    ]),
  ])}
  ${linesTable(
    [
      t('paper.columns.position'),
      t('paper.columns.item'),
      t('paper.columns.hsn'),
      { num: t('paper.columns.quantity') },
      ...(transfer ? [] : [{ num: t('challan.columns.value') }]),
    ],
    lines,
    ending,
  )}`;
  return paperDocument({
    title: `${title} ${data.challanNo}`,
    css,
    body,
    foot: footWords({ company, paper: title, number: data.challanNo, printedOn }, t),
    ...(cancelled ? { cancelled: cancelledWords(data.cancelledAt, t) } : {}),
  });
}
