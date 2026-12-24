// The selling company as every printed document shows it (BLUEPRINT §8.3, docs/08-design-system.md §6 Print
// templates): its letterhead strip across the top, its logo beside its legal name, registered
// address and GSTIN, and its bank account for payment. The print loader fills this in for the
// one company a job names (`documents.ts`); a template never reads the database.
import type { PrintCopy } from './copy';
import { html, type Html } from './html';

/** An image printed inline (the page may load nothing): its type and its bytes in base64. */
export interface PrintImage {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
}

export interface CompanyBankPrint {
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
}

export interface CompanyPrint {
  legalName: string;
  brandName: string;
  /** The registered address, one line each, without empty lines. */
  addressLines: string[];
  gstin: string | null;
  /** How to reach the company, as printed; each is left out until it is recorded. */
  phone: string | null;
  email: string | null;
  website: string | null;
  logo: PrintImage | null;
  /** The strip printed the full width of the page above everything else. */
  letterhead: PrintImage | null;
  bank: CompanyBankPrint | null;
}

const IMAGE_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** An image as a data address; the type is checked, so nothing but an image is ever inlined. */
export function imageSource(image: PrintImage): string {
  if (!IMAGE_TYPES.has(image.contentType) || !/^[A-Za-z0-9+/]*={0,2}$/.test(image.base64)) {
    throw new RangeError('not a printable image');
  }
  return `data:${image.contentType};base64,${image.base64}`;
}

export const companyCss = `
.letterhead-strip{display:block;width:100%;max-height:40mm;object-fit:contain;object-position:left top;margin:0 0 10px;}
.company{display:flex;gap:12px;align-items:flex-start;flex:1 1 0;min-width:0;overflow-wrap:anywhere;}
.company .logo{display:block;max-width:32mm;max-height:18mm;object-fit:contain;}
.company p{margin:0;}
.company .reach span{display:inline-block;max-width:100%;margin-right:8px;}
.company .reach span:last-child{margin-right:0;}
.bank{margin-top:10px;break-inside:avoid;}
.bank dl{margin:0;display:grid;grid-template-columns:auto minmax(0,1.6fr) auto minmax(0,1fr);gap:0 12px;}
.bank dt{color:var(--text-muted);}
.bank dd{margin:0;font-weight:510;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}
`;

/** The letterhead strip, when the company has one, for the top of the first page. */
export function letterheadStrip(company: CompanyPrint): Html | '' {
  return company.letterhead === null
    ? ''
    : html`<img class="letterhead-strip" src="${imageSource(company.letterhead)}" alt="" />`;
}

/**
 * An address on one line, its PIN code tied to the word before it, so that a line that is too long
 * never leaves the code alone on the next one.
 */
export const addressLine = (lines: readonly string[]): string =>
  lines.join(', ').replace(/ (?=\d{6}(?!\d))/g, '\u00a0');

/** The logo, legal name, address, GSTIN and how to reach it; a missing detail is left out. */
export function companyBlock(company: CompanyPrint, t: PrintCopy): Html {
  // An email and a web address say what they are; a phone number is named.
  const reach = [
    company.gstin === null ? null : `${t('company.gstin')}: ${company.gstin}`,
    company.phone === null ? null : `${t('company.phone')}: ${company.phone}`,
    company.email,
    company.website,
  ].filter((way) => way !== null);
  return html`<div class="company">
    ${
      company.logo === null
        ? ''
        : html`<img
            class="logo"
            src="${imageSource(company.logo)}"
            alt="${t('company.logo', { name: company.brandName })}"
          />`
    }
    <div>
      <h1>${company.legalName}</h1>
      ${company.addressLines.length === 0 ? '' : html`<p>${addressLine(company.addressLines)}</p>`}
      ${
        reach.length === 0
          ? ''
          : html`<p class="reach">${reach.map((way) => html`<span>${way}</span> `)}</p>`
      }
    </div>
  </div>`;
}

/** The bank account as pairs of a label and a value, the branch beside its bank. */
export function bankPairs(company: CompanyPrint, t: PrintCopy): [string, string][] {
  const bank = company.bank;
  if (bank === null) return [];
  return [
    [t('company.accountName'), company.legalName],
    [t('company.accountNumber'), bank.accountNumber],
    [
      t('company.bankName'),
      t('company.bankAndBranch', { bank: bank.bankName, branch: bank.branch }),
    ],
    [t('company.ifsc'), bank.ifsc],
  ];
}

/** The bank account for payment on two lines, or nothing when none is recorded. */
export function bankBlock(company: CompanyPrint, t: PrintCopy): Html | '' {
  if (company.bank === null) return '';
  return html`<section class="bank">
    <p class="label">${t('company.bankHeading')}</p>
    <dl>
      ${bankPairs(company, t).map(
        ([label, value]) =>
          html`<dt>${label}</dt>
            <dd>${value}</dd>`,
      )}
    </dl>
  </section>`;
}
