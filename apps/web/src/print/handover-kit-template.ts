// A4 handover kit (J11, docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06): the selling
// company's letterhead strip, logo and block (never the bank account), then the cover (the
// customer and site, the project's and the order's numbers, the handover day, what the kit holds
// and, for PM Surya Ghar, the maintenance contract's dates), a warranty card per installed serial,
// the other items delivered by name and quantity, and the commissioning report and net meter
// certificate drawn from their masked copies. Records only: no price, rate, cost or value, no
// phone number and no identity digit reach it. Light theme, 15 mm side margins, Inter embedded.
// Only the render worker prints it (ADR 0009).
import type { HandoverKitForPrint } from '@shakti/contracts';
import {
  companyBlock,
  companyCss,
  imageSource,
  letterheadStrip,
  type CompanyPrint,
} from './company';
import type { PrintImage } from './company';
import { printCopy } from './copy';
import { formatDate } from './format';
import { html, trusted } from './html';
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
.party{margin:14px 0 12px;padding:10px 12px;background:var(--surface-2);border-radius:6px;}
.party p{margin:0;}
.label{color:var(--text-muted);font-size:12px;line-height:16px;}
.party strong{font-weight:590;}
h3{font-size:14px;line-height:20px;font-weight:590;margin:16px 0 6px;}
ul.holds{margin:0;padding-left:18px;}
.cmc{margin-top:12px;padding:10px 12px;border:1px solid var(--border);border-radius:6px;break-inside:avoid;}
.cmc p{margin:0;}
section.cards{break-before:page;}
.card{border:1px solid var(--border-strong);border-radius:6px;padding:10px 12px;margin:0 0 8px;break-inside:avoid;}
.card dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:2px 12px;}
.card dt{color:var(--text-muted);}
.card dd{margin:0;font-variant-numeric:tabular-nums;}
.card .product{font-weight:590;}
table.items{width:100%;border-collapse:collapse;margin-top:4px;}
table.items th{font-weight:510;font-size:12px;line-height:16px;color:var(--text-muted);text-align:left;padding:6px;border-bottom:1px solid var(--border-strong);background:var(--surface-2);}
table.items th.num,table.items td.num{text-align:right;font-variant-numeric:tabular-nums;}
table.items td{padding:6px;border-bottom:1px solid var(--border);}
table.items tr{break-inside:avoid;}
section.certificate{break-before:page;}
section.certificate img{display:block;max-width:100%;max-height:245mm;margin:0 auto 8px;object-fit:contain;break-inside:avoid;}
.missing{color:var(--text-muted);}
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
  // the customer's: a date not recorded and a certificate not filed leave no line and no page.
  const dated = (label: string, value: string | null) =>
    value === null
      ? ''
      : html`<dt>${label}</dt>
          <dd>${formatDate(value)}</dd>`;
  const certificates = print.certificates.filter((c) => c.pages !== null && c.pages.length > 0);
  const certificateName = (key: HandoverKitCertificate['requirementKey']) =>
    t(`handoverKit.certificates.${key}`);
  const page = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <title>${t('handoverKit.title')} ${kit.projectNo}</title>
        <style>
          ${trusted(baseCss())}${trusted(companyCss)}${trusted(css)}
        </style>
      </head>
      <body>
        ${letterheadStrip(company)}
        <header class="letterhead">
          ${companyBlock(company, t)}
          <div class="meta">
            <h2>${t('handoverKit.title')}</h2>
            <dl>
              <dt>${t('handoverKit.project')}</dt>
              <dd>${kit.projectNo}</dd>
              <dt>${t('handoverKit.order')}</dt>
              <dd>${kit.soNo}</dd>
              <dt>${t('handoverKit.handedOver')}</dt>
              <dd>${formatDate(kit.handedOverAt)}</dd>
            </dl>
          </div>
        </header>
        <section class="party">
          <p class="label">${t('handoverKit.customer')}</p>
          <p><strong>${kit.customerName}</strong></p>
          ${site.map((line) => html`<p>${line}</p>`)}
        </section>
        <h3>${t('handoverKit.holdsTitle')}</h3>
        <ul class="holds">
          <li>${t('handoverKit.holds.cards')}</li>
          ${kit.items.length === 0 ? '' : html`<li>${t('handoverKit.holds.items')}</li>`}
          ${certificates.map((c) => html`<li>${certificateName(c.requirementKey)}</li>`)}
        </ul>
        ${
          kit.cmc === null
            ? ''
            : html`<section class="cmc">
                <p class="label">${t('handoverKit.cmcTitle')}</p>
                <p>
                  ${t('handoverKit.cmc', {
                    company: company.brandName,
                    start: formatDate(kit.cmc.startsOn),
                    end: formatDate(kit.cmc.endsOn),
                  })}
                </p>
              </section>`
        }
        <section class="cards">
          <h3>${t('handoverKit.cardsTitle')}</h3>
          ${
            kit.serials.length === 0
              ? html`<p class="missing">${t('handoverKit.noCards')}</p>`
              : kit.serials.map(
                  (s) =>
                    html`<div class="card">
                      <dl>
                        <dt>${t('handoverKit.card.product')}</dt>
                        <dd class="product">${s.itemName}</dd>
                        <dt>${t('handoverKit.card.serial')}</dt>
                        <dd>${s.serialNo}</dd>
                        ${dated(t('handoverKit.card.starts'), s.startsOn)}
                        ${dated(t('handoverKit.card.ends'), s.endsOn)}
                      </dl>
                    </div>`,
                )
          }
          ${
            kit.items.length === 0
              ? ''
              : html`<h3>${t('handoverKit.itemsTitle')}</h3>
                  <table class="items">
                    <thead>
                      <tr>
                        <th>${t('handoverKit.columns.item')}</th>
                        <th class="num">${t('handoverKit.columns.quantity')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${kit.items.map(
                        (item) =>
                          html`<tr>
                            <td>${item.name}</td>
                            <td class="num">${plainQty(item.qty)}</td>
                          </tr>`,
                      )}
                    </tbody>
                  </table>`
          }
        </section>
        ${certificates.map(
          (c) =>
            html`<section class="certificate">
              <h3>${certificateName(c.requirementKey)}</h3>
              ${(c.pages ?? []).map(
                (image) =>
                  html`<img
                    src="${imageSource(image)}"
                    alt="${certificateName(c.requirementKey)}"
                  />`,
              )}
            </section>`,
        )}
      </body>
    </html>`;
  const footer = html`<div
    style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;font-family:Inter,system-ui,sans-serif;font-size:8pt;color:${lightColor('text-muted')};"
  >
    <style>
      ${trusted(interFontFaces().split('\n')[0] ?? '')}
    </style>
    <span
      >${company.brandName} · ${kit.projectNo} ·
      ${t('handoverKit.printed', { date: formatDate(printedOn) })}</span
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
