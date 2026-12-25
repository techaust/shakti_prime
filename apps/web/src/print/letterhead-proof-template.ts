// A company's proof page (docs/03-roadmap-appendix/phase1.md §6.4): one A4 page with the letterhead, logo,
// address, GSTIN, phone, email, website, UPI ID and bank account exactly as every document prints them, and a list that says
// which of them is recorded, so an Executive can check the print before any quote carries it.
// The UPI ID also stands as a code that names the payee and asks for no amount, so that a wrong ID is
// found by scanning the proof and not by a customer paying it. Made of the parts every paper shares
// (`paper.ts`), so that it proves what they print; rendered by the same worker and Chromium.
import { upiPayeeLink } from '@shakti/domain';
import { bankBlock, type CompanyPrint } from './company';
import { printCopy, type PrintCopy } from './copy';
import { formatDate } from './format';
import { html, trusted, type Html } from './html';
import { paperDocument, paperHead, type PrintDocument } from './paper';
import { qrSvg } from './qr';
import type { TemplateOptions } from './styles';

export interface LetterheadProofPrint {
  company: CompanyPrint;
  /** The UPI ID a proforma asks for payment on; null when none is recorded. */
  upiId: string | null;
  /** The calendar date it was printed on, "YYYY-MM-DD" in IST. */
  printedOn: string;
}

const css = `
.intro{margin:14px 0 8px;}
table.checks{width:100%;margin-bottom:8px;}
table.checks th{font-weight:510;text-align:left;color:var(--text-muted);padding:4px 8px 4px 0;border-bottom:1px solid var(--border);width:34%;vertical-align:top;}
table.checks td{padding:4px 0;border-bottom:1px solid var(--border);vertical-align:top;overflow-wrap:anywhere;}
.missing{color:var(--text-muted);}
.scan{display:flex;gap:16px;align-items:center;margin:4px 0;}
.scan svg{width:104px;height:104px;flex:none;}
`;

/** One line of the check list: what is printed, or that it is not recorded yet. */
function check(label: string, value: Html | string | null, t: PrintCopy): Html {
  return html`<tr>
    <th scope="row">${label}</th>
    <td>${value ?? html`<span class="missing">${t('proof.missing')}</span>`}</td>
  </tr>`;
}

export async function renderLetterheadProof(
  proof: LetterheadProofPrint,
  options: TemplateOptions = {},
): Promise<PrintDocument> {
  const t = printCopy();
  const { company, upiId } = proof;
  const bank = company.bank;
  // The payee's name as a proforma's code writes it.
  const code =
    upiId === null ? null : await qrSvg(upiPayeeLink({ upiId, name: company.brandName }));
  const upi =
    code === null
      ? null
      : html`${upiId}
          <div class="scan">${trusted(code)}<span>${t('proof.scan')}</span></div>`;
  const printedOn = t('paper.printedOn', { date: formatDate(proof.printedOn) });
  const body = html`${paperHead(
      {
        company,
        title: t('proof.heading'),
        facts: [[t('paper.date'), formatDate(proof.printedOn)]],
      },
      t,
    )}
    <p class="intro">${t('proof.intro')}</p>
    <table class="checks">
      <tbody>
        ${check(t('proof.letterhead'), company.letterhead ? t('proof.printedAbove') : null, t)}
        ${check(t('proof.logo'), company.logo ? t('proof.printedBeside') : null, t)}
        ${check(t('proof.legalName'), company.legalName, t)}
        ${check(t('proof.brandName'), company.brandName, t)}
        ${check(
          t('proof.address'),
          company.addressLines.length === 0
            ? null
            : html`${company.addressLines.map((line) => html`<div>${line}</div>`)}`,
          t,
        )}
        ${check(t('company.gstin'), company.gstin, t)}
        ${check(t('company.phone'), company.phone, t)}
        ${check(t('company.email'), company.email, t)}
        ${check(t('company.website'), company.website, t)} ${check(t('proforma.upi'), upi, t)}
        ${check(t('company.bankName'), bank?.bankName ?? null, t)}
        ${check(t('company.accountNumber'), bank?.accountNumber ?? null, t)}
        ${check(t('company.ifsc'), bank?.ifsc ?? null, t)}
        ${check(t('company.branch'), bank?.branch ?? null, t)}
      </tbody>
    </table>
    ${bankBlock(company, t)}`;
  return paperDocument(
    {
      title: t('proof.title', { name: company.brandName }),
      css,
      body,
      foot: `${company.brandName} · ${t('proof.heading')} · ${printedOn}`,
    },
    options,
  );
}
