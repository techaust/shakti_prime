// Structure tests for the print templates. They run without Chromium; the rendered PDFs,
// page counts and QR scans are checked by `pnpm spike:print`.
import { labelColors } from '@shakti/tokens';
import QRCode from 'qrcode';
import { SUBSIDY_GATE_KEYS, type SubsidyGateKey } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { bankBlock, companyBlock, imageSource, type CompanyPrint } from './company';
import { printCopy } from './copy';
import {
  spikeCompany,
  spikeHandoverKit,
  spikeLabels,
  spikeProforma,
  spikeQuote,
} from './fixtures/spike-documents';
import { discomPackFacts } from './discom-pack-facts';
import { declaresInstalled, renderDiscomPack } from './discom-pack-template';
import { fixtureDiscomPackPrint } from './fixtures/discom-pack';
import { formatRupees } from './format';
import { renderHandoverKit, warrantyRows } from './handover-kit-template';
import { escapeHtml, html, trusted } from './html';
import { renderLabelsHtml } from './label-template';
import { renderLetterheadProof } from './letterhead-proof-template';
import { QUIET_ZONE, qrMatrix, qrSvg } from './qr';
import { wordsOf } from './fixtures/figures';
import { renderProforma, type ProformaPrint } from './proforma-template';
import { renderQuote } from './quote-template';
import { renderStockCountSheet, type StockCountPrint } from './stock-count-template';
import { baseCss, lightColor } from './styles';

describe('html', () => {
  it('escapes interpolated text and keeps trusted markup', () => {
    const name = '<script>alert(1)</script> & "Sons"';
    expect(html`<p>${name}</p>`.value).toBe(`<p>${escapeHtml(name)}</p>`);
    expect(html`<p>${trusted('<b>ok</b>')}</p>`.value).toBe('<p><b>ok</b></p>');
    // Prettier lays out `html` templates like HTML, so compare without the space between tags.
    expect(
      html`<ul>
        ${['a', 'b'].map((x) => html`<li>${x}</li>`)}
      </ul>`.value.replace(/>\s+</g, '><'),
    ).toBe('<ul><li>a</li><li>b</li></ul>');
  });
});

describe('print styles', () => {
  it('carry Inter inline and only the light theme', () => {
    const css = baseCss();
    expect(css).toContain('font-family:Inter');
    expect(css).toMatch(/src:url\(data:font\/woff2;base64,/);
    // The static files cover every weight the templates use (400, 510, 590) without a gap.
    expect(css.match(/font-weight:\d+ \d+/g)).toEqual([
      'font-weight:1 449',
      'font-weight:450 549',
      'font-weight:550 1000',
    ]);
    expect(css).not.toMatch(/https?:/);
    expect(css).not.toContain('prefers-color-scheme');
    expect(css).toContain(`--bg:${lightColor('bg')};`);
    expect(css).toContain(`--text:${lightColor('text')};`);
    expect(css).toContain('color-scheme:light');
  });

  it('leave the font to the viewer for an on-screen preview, still light', async () => {
    expect(baseCss({ fonts: 'viewer' })).not.toContain('@font-face');
    expect(baseCss({ fonts: 'viewer' })).toContain(`--bg:${lightColor('bg')};`);
    const { html: page, options } = await renderQuote(spikeQuote(1), { fonts: 'viewer' });
    expect(page).not.toContain('@font-face');
    expect(page).toContain(en.print.quote.title);
    expect(options.footerTemplate).not.toContain('@font-face');
    const labels = await renderLabelsHtml(spikeLabels(1), '100x50', { fonts: 'viewer' });
    expect(labels).not.toContain('@font-face');
  });
});

describe('quotation template', () => {
  it('prints the quotation from the catalogue words and the given amounts', async () => {
    const quote = spikeQuote(1);
    const { html: page, options } = await renderQuote(quote);
    expect(page).toContain(en.print.quote.title);
    expect(page).toContain(quote.number);
    expect(page).toContain('27-09-2026');
    expect(page).toContain(formatRupees(quote.totals.total));
    expect(page).toContain(quote.totals.totalInWords);
    for (const line of quote.lines) expect(page).toContain(escapeHtml(line.description));
    expect(page).toMatch(/http-equiv="Content-Security-Policy"\s+content="default-src 'none'/);
    expect(options.format).toBe('A4');
    expect(options.margin).toMatchObject({ left: '15mm', right: '15mm' });
    expect(options.footerTemplate).toContain('<span class="pageNumber"></span>');
    expect(options.footerTemplate).toContain('<span class="totalPages"></span>');
  });

  it('escapes a customer name instead of running it', async () => {
    const quote = spikeQuote(1);
    quote.customer.name = '<img src=x onerror=alert(1)>';
    const { html: page } = await renderQuote(quote);
    expect(page).not.toContain('<img src=x');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('prints the selling company’s letterhead, logo and bank account, and no other company', async () => {
    const images = {
      logo: { contentType: 'image/png' as const, base64: 'AQID' },
      letterhead: { contentType: 'image/jpeg' as const, base64: 'BAUG' },
    };
    const quote = { ...spikeQuote(1), company: spikeCompany(images) };
    const { html: page, options } = await renderQuote(quote);
    expect(page).toContain('src="data:image/jpeg;base64,BAUG"');
    expect(page).toContain('src="data:image/png;base64,AQID"');
    expect(page.indexOf('BAUG')).toBeLessThan(page.indexOf('AQID'));
    const bank = quote.company.bank;
    if (bank === null) throw new Error('the fixture has an account');
    for (const value of [bank.bankName, bank.accountNumber, bank.ifsc, bank.branch]) {
      expect(page).toContain(escapeHtml(value));
    }
    expect(page).toContain(en.print.company.bankHeading);
    expect(page).toContain(quote.company.gstin ?? '');
    expect(options.footerTemplate).toContain(quote.company.brandName);
    // Another company's details appear nowhere on it.
    expect(page).not.toContain('Shakti Motor Pumps');
    const without = await renderQuote({ ...quote, company: { ...quote.company, bank: null } });
    expect(without.html).not.toContain(en.print.company.bankHeading);
    expect(without.html).not.toContain(bank.accountNumber);
  });

  it('draws the QR code for the quotation link', async () => {
    const quote = spikeQuote(1);
    const { html: page } = await renderQuote(quote);
    expect(page).toContain(await qrSvg(quote.link));
  });
});

/** A page without its styles, whose embedded font could spell any short word. */
const shown = (page: string) => page.replace(/<style>[\s\S]*?<\/style>/g, '');

describe('proforma template (FN1)', () => {
  it('prints the proforma with its order, the tax split, the total in words and the payments', async () => {
    const proforma = spikeProforma();
    const { html: page, options } = await renderProforma(proforma);
    expect(page).toContain(en.print.proforma.title);
    expect(page).toContain(proforma.number);
    expect(page).toContain(proforma.orderNumber);
    expect(page).toContain('29-09-2026');
    expect(page).toContain(formatRupees(proforma.totals.total));
    expect(page).toContain(proforma.totals.totalInWords);
    for (const tax of proforma.totals.taxes) expect(page).toContain(formatRupees(tax.amount));
    for (const line of proforma.lines) {
      expect(page).toContain(escapeHtml(line.description));
      expect(page).toContain(line.hsn);
    }
    for (const payment of proforma.payments) expect(page).toContain(payment.label);
    expect(page).toContain(escapeHtml(en.print.proforma.note));
    expect(page).not.toContain(en.print.paper.cancelled);
    expect(options.format).toBe('A4');
    expect(options.margin).toMatchObject({ left: '15mm', right: '15mm' });
    expect(options.footerTemplate).toContain(proforma.number);
  });

  it('prints the bank account, the UPI ID and its code, and none of them when none is recorded', async () => {
    const proforma = spikeProforma();
    const { html: page } = await renderProforma(proforma);
    expect(page).toContain(en.print.company.bankHeading);
    expect(page).toContain(proforma.upiId ?? '');
    expect(page).toContain(await qrSvg(proforma.payLink ?? ''));
    const bare = await renderProforma({
      ...proforma,
      upiId: null,
      payLink: null,
      company: { ...proforma.company, bank: null },
    });
    expect(bare.html).not.toContain(en.print.company.bankHeading);
    expect(shown(bare.html)).not.toMatch(/UPI|<svg/);
    expect(bare.html).toContain(
      formatRupees(proforma.ask.kind === 'now' ? proforma.ask.amount : '').replace('.00', ''),
    );
  });

  it('draws a code only for an amount that is due now, whatever link it is handed', async () => {
    const proforma = spikeProforma();
    const asks: ProformaPrint['ask'][] = [
      { kind: 'next', amount: '100.00', position: 1, of: 2 },
      { kind: 'loan', until: 'disbursed', position: 1, of: 2 },
      { kind: 'total', amount: proforma.totals.total },
      { kind: 'settled' },
      { kind: 'cancelled' },
    ];
    for (const ask of asks) {
      const page = shown((await renderProforma({ ...proforma, ask })).html);
      expect(page, ask.kind).not.toContain('<svg');
      expect(page, ask.kind).not.toContain('Pay now');
      // It says that it asks for payment only when it does.
      expect(page.includes(escapeHtml(en.print.proforma.note)), ask.kind).toBe(
        ask.kind === 'total',
      );
      expect(page.includes(escapeHtml(en.print.proforma.noteNothingDue)), ask.kind).toBe(
        ['next', 'loan', 'settled'].includes(ask.kind),
      );
    }
    // Nothing to pay is said in words, with the payment that comes next and when.
    const { html: next } = await renderProforma({
      ...proforma,
      ask: { kind: 'next', amount: '100.00', position: 2, of: 2 },
    });
    expect(next).toContain(en.print.proforma.pay.nothing);
    expect(next).toContain('₹100<');
  });

  it('heads the UPI ID of a company with no bank account with words that ask only when it asks', async () => {
    const proforma = spikeProforma();
    const heading = async (ask: ProformaPrint['ask'], bank = false) =>
      /<div class="where">\s*<p class="label">\s*([^<]*?)\s*<\/p>/.exec(
        (
          await renderProforma({
            ...proforma,
            ask,
            payLink: null,
            ...(bank ? {} : { company: { ...proforma.company, bank: null } }),
          })
        ).html,
      )?.[1];
    const nothingDue: ProformaPrint['ask'][] = [
      { kind: 'next', amount: '100.00', position: 1, of: 2 },
      { kind: 'loan', until: 'disbursed', position: 1, of: 2 },
      { kind: 'settled' },
    ];
    for (const ask of nothingDue) expect(await heading(ask), ask.kind).toBe('Our UPI ID');
    expect(await heading({ kind: 'total', amount: proforma.totals.total })).toBe('Pay by UPI');
    // With a bank account the heading is the account's, whether or not something is due.
    for (const ask of [...nothingDue, proforma.ask]) {
      expect(await heading(ask, true), ask.kind).toBe(en.print.company.bankHeading);
    }
  });

  it('says that a payment waits for the loan, and names no amount to pay now', async () => {
    const proforma = spikeProforma();
    const box = async (ask: ProformaPrint['ask']) =>
      wordsOf(
        /<div class="what">([\s\S]*?)<\/div>/.exec(
          (await renderProforma({ ...proforma, ask })).html,
        )?.[1] ?? '',
      );
    expect(await box({ kind: 'loan', until: 'disbursed', position: 1, of: 2 })).toBe(
      'Nothing to pay now As on 29-09-2026 Payment 1 of 2 waits until your loan is paid out.',
    );
    expect(await box({ kind: 'loan', until: 'sanctioned', position: 1, of: 1 })).toBe(
      'Nothing to pay now As on 29-09-2026 The payment waits until your loan is sanctioned.',
    );
  });

  it('says once, under the payments, that a waived rest of the total is not asked for', async () => {
    const proforma = spikeProforma();
    const said = async (restNotAsked: boolean) =>
      shown((await renderProforma({ ...proforma, restNotAsked })).html).split(
        en.print.proforma.notAsked,
      ).length - 1;
    expect(await said(true)).toBe(1);
    expect(await said(false)).toBe(0);
  });

  it('says a cancelled proforma is cancelled, and when, and shows nowhere to pay', async () => {
    const proforma = spikeProforma();
    proforma.customer.name = '<img src=x onerror=alert(1)>';
    const { html: page, options } = await renderProforma({
      ...proforma,
      ask: { kind: 'cancelled' },
      cancelledOn: '2026-10-02',
    });
    expect(page).toContain('Cancelled on 02-10-2026');
    expect(options.footerTemplate).toContain('Cancelled on 02-10-2026');
    for (const gone of [
      en.print.company.bankHeading,
      proforma.company.bank?.accountNumber ?? '',
      proforma.company.bank?.ifsc ?? '',
      proforma.upiId ?? '',
      'UPI',
      '<svg',
      // It asks for nothing, so it does not say that it does.
      en.print.proforma.note,
    ]) {
      expect(shown(page)).not.toContain(gone);
    }
    expect(page).not.toContain('<img src=x');
  });
});

describe('labels', () => {
  it('prints one label per entry with its own QR code', async () => {
    const labels = spikeLabels(3);
    const page = await renderLabelsHtml(labels, '50x25');
    expect(page.match(/<div class="label serial [^"]+">/g)).toHaveLength(3);
    expect(page).toContain('@page{size:50mm 25mm;margin:0;}');
    for (const label of labels) {
      expect(page).toContain(label.serialNo);
      const ink = { dark: labelColors.ink, light: labelColors.paper };
      expect(page).toContain(await qrSvg(label.qrPayload, QUIET_ZONE, ink));
    }
    expect(page).toContain(en.print.label.serial);
  });

  it('sizes the large label at 100 by 50 mm', async () => {
    const page = await renderLabelsHtml(spikeLabels(1), '100x50');
    expect(page).toContain('@page{size:100mm 50mm;margin:0;}');
  });
});

describe('qr', () => {
  it('encodes the payload the label was given', () => {
    const payload = spikeLabels(1)[0]?.qrPayload ?? '';
    const matrix = qrMatrix(payload);
    const direct = QRCode.create(payload, { errorCorrectionLevel: 'M' }).modules;
    expect(matrix).toHaveLength(direct.size);
    expect(matrix.flat().map((dark) => (dark ? 1 : 0))).toEqual(Array.from(direct.data));
  });

  it('draws dark modules in the text colour on the background colour', async () => {
    const svg = await qrSvg('https://shaktiprime.com/s/ASH26C000001');
    expect(svg).toContain(lightColor('text'));
    expect(svg).toContain(lightColor('bg'));
  });
});

describe('the company block', () => {
  it('inlines only images, never another address', () => {
    expect(imageSource({ contentType: 'image/png', base64: 'AQID' })).toBe(
      'data:image/png;base64,AQID',
    );
    expect(() => imageSource({ contentType: 'text/html' as 'image/png', base64: 'AQID' })).toThrow(
      RangeError,
    );
    expect(() => imageSource({ contentType: 'image/png', base64: '"><script>' })).toThrow(
      RangeError,
    );
  });

  it('escapes a company name and leaves out what is not recorded', () => {
    const t = printCopy();
    const company = {
      ...spikeCompany(),
      legalName: '<b>Agro</b> & Sons',
      gstin: null,
      bank: null,
    };
    const block = companyBlock(company, t).value;
    expect(block).toContain('&lt;b&gt;Agro&lt;/b&gt; &amp; Sons');
    expect(block).not.toContain(en.print.company.gstin);
    expect(block).not.toContain('<img');
    expect(bankBlock(company, t)).toBe('');
  });

  it('says how to reach the company, each only when recorded', () => {
    const t = printCopy();
    const { phone, email, website } = en.print.company;
    const bare = companyBlock(spikeCompany(), t).value;
    for (const label of [phone, email, website]) expect(bare).not.toContain(label);
    expect(bare).not.toContain('@');
    const known = {
      ...spikeCompany(),
      phone: '+91 98123 45678',
      email: 'office@agrosolarhub.in',
      website: 'agrosolarhub.in',
    };
    const block = companyBlock(known, t).value;
    expect(block).toContain(`<span>${phone}: +91 98123 45678</span>`);
    expect(block).toContain('<span>office@agrosolarhub.in</span>');
    expect(block).toContain('<span>agrosolarhub.in</span>');
    const phoneOnly = companyBlock({ ...known, email: null, website: null }, t).value;
    expect(phoneOnly).toContain(phone);
    expect(phoneOnly).not.toContain('agrosolarhub.in');
  });

  it('prints the address on one line, its PIN code tied to the word before it', () => {
    const block = companyBlock(spikeCompany(), printCopy()).value;
    expect(block).toContain(
      '<p>Plot 14, Sitapura Industrial Area, Jaipur, Rajasthan\u00a0302022</p>',
    );
  });

  it('is printed by every paper that carries the company', async () => {
    const company = { ...spikeCompany(), phone: '+91 98123 45678', website: 'agrosolarhub.in' };
    const papers = {
      quote: (await renderQuote({ ...spikeQuote(), company })).html,
      proforma: (await renderProforma({ ...spikeProforma(), company })).html,
      kit: renderHandoverKit(spikeHandoverKit(1), company, '2026-10-04').html,
      pack: renderDiscomPack({ ...fixtureDiscomPackPrint(), company }).html,
      proof: (await renderLetterheadProof({ company, upiId: null, printedOn: '2026-10-04' })).html,
    };
    for (const [paper, page] of Object.entries(papers)) {
      expect(page, paper).toContain('+91 98123 45678');
      expect(page, paper).toContain('agrosolarhub.in');
    }
  });
});

describe('the proof page', () => {
  it('prints every detail as documents do, and says which are not recorded yet', async () => {
    const company = spikeCompany({ logo: { contentType: 'image/png', base64: 'AQID' } });
    const { html: page, options } = await renderLetterheadProof({
      company,
      upiId: 'agrosolarhub@sbi',
      printedOn: '2026-10-04',
    });
    expect(page).toMatch(/UPI ID<\/th>\s*<td>\s*agrosolarhub@sbi\s*<div class="scan">\s*<svg/);
    expect(page).toContain(escapeHtml(en.print.proof.scan));
    expect(page).toContain(en.print.proof.heading);
    expect(page).toContain(escapeHtml(company.legalName));
    for (const line of company.addressLines) expect(page).toContain(escapeHtml(line));
    expect(page).toContain(company.gstin ?? '');
    const bank = company.bank;
    if (bank === null) throw new Error('the fixture has an account');
    for (const value of [bank.bankName, bank.accountNumber, bank.ifsc, bank.branch]) {
      expect(page).toContain(escapeHtml(value));
    }
    expect(page).toContain(en.print.proof.printedBeside);
    // No letterhead in the fixture: the list says so.
    expect(page).toContain(en.print.proof.missing);
    expect(page).not.toContain('class="letterhead-strip"');
    expect(page).toMatch(/http-equiv="Content-Security-Policy"\s+content="default-src 'none'/);
    expect(options).toMatchObject({ format: 'A4', margin: { left: '15mm', right: '15mm' } });
    expect(options.footerTemplate).toContain('04-10-2026');
    expect(options.footerTemplate).toContain(escapeHtml(company.brandName));
  });

  it('marks the GSTIN, address, phone and account not recorded when they are not', async () => {
    const company = { ...spikeCompany(), addressLines: [], gstin: null, bank: null };
    const { html: page } = await renderLetterheadProof({
      company,
      upiId: null,
      printedOn: '2026-10-04',
    });
    // Letterhead, logo, address, GSTIN, phone, email, website, UPI ID and the four bank lines.
    expect(page.match(new RegExp(en.print.proof.missing, 'g'))).toHaveLength(12);
    expect(page).not.toContain(en.print.company.bankHeading);
    // No code to scan, and no word of one, without a UPI ID.
    expect(page).not.toContain('<svg');
    expect(page).not.toContain(escapeHtml(en.print.proof.scan));
  });
});

describe('the stock count sheet', () => {
  const sheet = (showsValues: boolean): StockCountPrint => ({
    company: 'Shakti Supreme',
    hub: '<Main> godown (GD-1)',
    scope: 'The whole hub',
    state: 'Posted',
    startedAt: '2026-11-27T09:00:00.000Z',
    startedBy: 'Inventory Manager',
    postedAt: '2026-11-27T12:45:00.000Z',
    note: 'Month-end count',
    lines: [
      {
        bin: 'CA-01',
        item: 'Cable <4 mm>',
        sku: 'CAB-4',
        serial: null,
        foundFrom: null,
        atStart: '1250.000',
        moved: '-10.000',
        expected: '1240.000',
        counted: '1238.500',
        variance: '-1.500',
        value: showsValues ? '-150.00' : null,
      },
      {
        bin: 'CA-01',
        item: 'Pump',
        sku: 'PMP-1',
        serial: 'SP-003',
        foundFrom: null,
        atStart: '1.000',
        moved: '0.000',
        expected: '1.000',
        counted: null,
        variance: null,
        value: null,
      },
    ],
    showsValues,
    netValue: showsValues ? '-150.00' : null,
    printedOn: '2026-11-28',
  });

  it('says so when the records held no stock where it was counted', () => {
    const { html: page } = renderStockCountSheet({ ...sheet(true), lines: [], netValue: '0.00' });
    expect(page).toContain(en.print.stockCount.empty);
    expect(page).toContain('<strong class="value">None</strong>');
    expect(page).toContain('<td colspan="8">');
    expect(page).not.toContain(en.print.stockCount.netValue);
    expect(renderStockCountSheet(sheet(true)).html).not.toContain(en.print.stockCount.empty);
  });

  it('prints every line with its quantities and difference, escaped, on A4', () => {
    const { html: page, options } = renderStockCountSheet(sheet(false));
    expect(page).toContain(en.print.stockCount.title);
    expect(page).toContain(escapeHtml('<Main> godown (GD-1)'));
    expect(page).toContain(escapeHtml('Cable <4 mm>'));
    expect(page).not.toContain('<Main>');
    expect(page).toContain('1,250');
    expect(page).toContain('-10');
    expect(page).toContain('1,238.5');
    expect(page).toContain('-1.5');
    expect(page).toContain('SP-003');
    expect(page).toContain(en.print.stockCount.notCounted);
    // Started and posted in IST.
    expect(page).toContain('14:30');
    expect(page).toContain('18:15');
    expect(page).toContain(en.print.stockCount.signApproved);
    expect(page).toMatch(/http-equiv="Content-Security-Policy"\s+content="default-src 'none'/);
    expect(options).toMatchObject({ format: 'A4' });
  });

  it('prints values only for a reader of costs', () => {
    const without = renderStockCountSheet(sheet(false)).html;
    expect(without).not.toContain(en.print.stockCount.columns.value);
    expect(without).not.toContain(en.print.stockCount.netValue);
    expect(without).not.toContain(formatRupees('-150.00'));
    const withValues = renderStockCountSheet(sheet(true)).html;
    expect(withValues).toContain(en.print.stockCount.columns.value);
    expect(withValues).toContain(en.print.stockCount.netValue);
    expect(withValues).toContain(formatRupees('-150.00'));
  });

  it('says under a serial which bin the records had it in, and by the net value when that bin was not counted', () => {
    const found = (showsValues: boolean, inCount: boolean): StockCountPrint => ({
      ...sheet(showsValues),
      lines: [
        {
          bin: 'CA-01',
          item: 'Pump',
          sku: 'PMP-1',
          serial: 'SP-004',
          foundFrom: { bin: 'A2', hub: 'Shed <B>', inCount },
          atStart: '0.000',
          moved: '0.000',
          expected: '0.000',
          counted: '1.000',
          variance: '1.000',
          value: showsValues ? '1250.50' : null,
        },
      ],
      netValue: showsValues ? '1250.50' : null,
    });
    const sentence = `The records had it in bin A2, ${escapeHtml('Shed <B>')}.`;
    const moved = escapeHtml(en.print.stockCount.foundElsewhere);
    const away = renderStockCountSheet(found(true, false)).html;
    expect(away).toContain(sentence);
    expect(away).not.toContain('<B>');
    expect(away).toContain(moved);
    // The figures stay as they were.
    expect(away).toContain(formatRupees('1250.50'));
    const counted = renderStockCountSheet(found(true, true)).html;
    expect(counted).toContain(sentence);
    expect(counted).not.toContain(moved);
    // Without values there is no net value to explain, and the old bin is still named.
    const without = renderStockCountSheet(found(false, false)).html;
    expect(without).toContain(sentence);
    expect(without).not.toContain(moved);
    const plain = renderStockCountSheet(sheet(true)).html;
    expect(plain).not.toContain('The records had it in');
    expect(plain).not.toContain(moved);
  });
});

describe('the order of a stock count sheet', () => {
  const line = (item: string, counted: string | null, variance: string | null) => ({
    bin: 'RACK-01-SHELF-04',
    item,
    sku: 'CBL-4',
    serial: null,
    foundFrom: null,
    atStart: '10.000',
    moved: '0.000',
    expected: '10.000',
    counted,
    variance,
    value: null,
  });
  const sheet: StockCountPrint = {
    company: 'Shakti Supreme',
    hub: 'Main godown (GD-1)',
    scope: 'The whole hub',
    state: 'Being reviewed',
    startedAt: '2026-11-27T09:00:00.000Z',
    startedBy: 'Rekha Verma',
    postedAt: null,
    note: null,
    lines: [
      line('Agrees', '10.000', '0.000'),
      line('Not reached', null, null),
      line('Short', '8.000', '-2.000'),
    ],
    showsValues: false,
    netValue: null,
    printedOn: '2026-11-27',
  };
  const shown = (over: Partial<StockCountPrint> = {}) =>
    renderStockCountSheet({ ...sheet, ...over }).html.replace(/<style>[\s\S]*?<\/style>/g, '');

  it('says first how many lines differ, then lists those, those not counted and the rest', () => {
    const page = shown();
    const words = en.print.stockCount;
    const order = [
      words.differ,
      '1 of 3',
      '1 line was not counted',
      words.groups.differ,
      'Short',
      words.groups.notCounted,
      'Not reached',
      words.groups.agree,
      'Agrees',
      words.signCounted,
      words.signReviewed,
      words.signApproved,
    ].map((part) => page.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('gives no heading to a group without lines', () => {
    const page = shown({ lines: [line('Agrees', '10.000', '0.000')] });
    expect(page).toContain('0 of 1');
    expect(page).not.toContain(en.print.stockCount.groups.differ);
    expect(page).not.toContain(en.print.stockCount.groups.notCounted);
    expect(page).toContain(en.print.stockCount.groups.agree);
  });

  it('numbers its pages by the page’s own print rules, no word able to end them', () => {
    const { html: page } = renderStockCountSheet({ ...sheet, hub: '"; } * { color: red' });
    const rules = /@page\{[\s\S]*?\n\}/.exec(page)?.[0] ?? '';
    expect(rules).toContain('content:"Page " counter(page) " of " counter(pages) ""');
    expect(rules).not.toContain('color: red');
    expect(rules).toContain('Stock count sheet');
  });
});

describe('the handover kit (J11)', () => {
  const photo = { contentType: 'image/png' as const, base64: 'iVBORw0KGgo=' };

  it('prints the answers, each warranty, the other items and the certificates, light only', () => {
    const print = spikeHandoverKit(25, photo);
    const company = spikeCompany();
    const { html: page, options } = renderHandoverKit(print, company, '2026-11-28');
    expect(page).toContain(en.print.handoverKit.title);
    expect(page).toContain(print.kit.projectNo);
    expect(page).toContain(print.kit.soNo);
    expect(page).toContain('28-11-2026');
    expect(page).toContain(escapeHtml(print.kit.customerName));
    for (const s of print.kit.serials) expect(page).toContain(s.serialNo);
    expect(page).toContain('27-11-2051');
    expect(page).toContain('DC cable, 4 sq mm');
    expect(page).toMatch(/<td class="num">30 m<\/td>/);
    expect(page).toContain(en.print.handoverKit.certificates.commissioning_report);
    expect(page).toContain(`data:image/png;base64,${photo.base64}`);
    expect(page).toContain('27-11-2031');
    expect(page).not.toContain('prefers-color-scheme: dark');
    expect(options.format).toBe('A4');
    expect(options.margin).toMatchObject({ left: '15mm', right: '15mm' });
    expect(options.footerTemplate).toContain(print.kit.projectNo);
  });

  it('prints the letterhead without the bank account, and no price, phone or identity digit', () => {
    const print = spikeHandoverKit(3);
    const company = spikeCompany();
    const { html: page } = renderHandoverKit(print, company, '2026-11-28');
    expect(page).toContain(escapeHtml(company.legalName));
    expect(page).not.toContain(en.print.company.bankHeading);
    expect(page).not.toContain(company.bank?.accountNumber ?? 'no account');
    expect(page).not.toContain('₹');
    // The words printed, without the embedded font and pictures.
    const words = page.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/data:[^"]+/g, '');
    expect(words).not.toMatch(/\+91|\b\d{4}\s?\d{4}\s?\d{4}\b/);
  });

  it('gives one row to the serials of one product with the same dates, and another to other dates', () => {
    const serial = (serialNo: string, itemName: string, endsOn: string | null) => ({
      itemName,
      serialNo,
      startsOn: '2026-11-28',
      endsOn,
    });
    const rows = warrantyRows([
      serial('A1', 'Solar panel', '2051-11-27'),
      serial('B1', 'Inverter', '2031-11-27'),
      serial('A2', 'Solar panel', '2051-11-27'),
      serial('A3', 'Solar panel', null),
    ]);
    expect(rows.map((row) => [row.itemName, row.endsOn, row.serials])).toEqual([
      ['Solar panel', '2051-11-27', ['A1', 'A2']],
      ['Inverter', '2031-11-27', ['B1']],
      ['Solar panel', null, ['A3']],
    ]);
    // Twenty-five panels are one row, each serial whole.
    const print = spikeHandoverKit(25);
    const { html: page } = renderHandoverKit(print, spikeCompany(), '2026-11-28');
    expect(page.match(/class="product"/g)).toHaveLength(warrantyRows(print.kit.serials).length);
    expect(page.match(/class="whole"/g)).toHaveLength(25);
  });

  it('says whom to call by what the company records, and nothing when it records neither', () => {
    const words = (over: Partial<CompanyPrint>) =>
      renderHandoverKit(spikeHandoverKit(1), { ...spikeCompany(), ...over }, '2026-11-28').html;
    const phone = '+91 98123 45678';
    const email = 'office@agrosolarhub.in';
    // No line end breaks the number.
    const whole = '+91\u00a098123\u00a045678';
    expect(words({ phone, email })).toContain(
      `If a product does not work, call Agro Solar Hub on ${whole} or write to ${email}. Keep its serial number at hand.`,
    );
    expect(words({ phone, email: null })).toContain(`call Agro Solar Hub on ${whole}. Keep its`);
    expect(words({ phone: null, email })).toContain(`write to Agro Solar Hub at ${email}, with`);
    expect(words({ phone: null, email: null })).not.toContain('If a product does not work');
  });

  it('escapes a customer name and an item instead of running them', () => {
    const print = spikeHandoverKit(1);
    print.kit.customerName = '<img src=x onerror=alert(1)>';
    print.kit.items = [{ name: '<script>alert(1)</script>', qty: '1.000', unit: 'nos' }];
    const { html: page } = renderHandoverKit(print, spikeCompany(), '2026-11-28');
    expect(page).not.toContain('<img src=x');
    expect(page).not.toContain('<script>alert(1)');
    expect(page).toContain(escapeHtml('<img src=x onerror=alert(1)>'));
  });

  it('leaves out what is not recorded: no empty certificate page, no promise of one, no empty date', () => {
    const print = spikeHandoverKit(2, photo);
    print.kit.items = [];
    print.kit.serials = print.kit.serials.map((s) => ({ ...s, startsOn: null, endsOn: null }));
    print.certificates = print.certificates.map((c) => ({ ...c, pages: null }));
    const { html: page } = renderHandoverKit(print, spikeCompany(), '2026-11-28');
    expect(page).not.toMatch(/not recorded yet/i);
    expect(page).not.toContain(en.print.handoverKit.certificates.commissioning_report);
    expect(page).not.toContain(en.print.handoverKit.certificates.net_meter_certificate);
    expect(page).not.toContain(en.print.handoverKit.holds.items);
    expect(page).not.toContain(en.print.handoverKit.columns.until);
    expect(page).toContain(en.print.handoverKit.holds.warranty);
    expect(page).toContain(print.kit.serials[0]?.serialNo ?? 'no serial');
  });

  it('says a standard project’s kit has no maintenance contract, and a kit with no serial no warranty', () => {
    const print = spikeHandoverKit(0);
    print.kit.flow = 'standard';
    print.kit.cmc = null;
    const { html: page } = renderHandoverKit(print, spikeCompany(), '2026-11-28');
    expect(page).not.toContain(en.print.handoverKit.cmcTitle);
    expect(page).toContain(en.print.handoverKit.noSerials);
  });
});

// J10 DISCOM packs
describe('the pack for the electricity company (J10)', () => {
  const words = en.print.discomPack;

  it('prints four parts on A4 from the records, on the company’s letterhead, light only', () => {
    const images = {
      logo: { contentType: 'image/png' as const, base64: 'AQID' },
      letterhead: { contentType: 'image/jpeg' as const, base64: 'BAUG' },
    };
    const data = { ...fixtureDiscomPackPrint(), company: spikeCompany(images) };
    const { html: page, options } = renderDiscomPack(data);
    expect(options.format).toBe('A4');
    expect(page.match(/class="part"/g)).toHaveLength(3);
    for (const heading of [
      words.title,
      words.sldHeading,
      words.earthingHeading,
      words.structuralHeading,
    ]) {
      expect(page).toContain(heading);
    }
    // The letterhead strip once, at the top of the cover; the logo and the company on each part.
    expect(page.match(/data:image\/jpeg;base64,BAUG/g)).toHaveLength(1);
    expect(page.match(/data:image\/png;base64,AQID/g)).toHaveLength(4);
    expect(page).toContain(data.company.gstin ?? '');
    // Never the bank account, which a pack does not carry.
    expect(page).not.toContain(data.company.bank?.accountNumber ?? '');
    expect(page).not.toContain(en.print.company.bankHeading);
    // Light tokens only, Inter embedded, nothing loaded from outside the page.
    expect(page).toContain(`--bg:${lightColor('bg')};`);
    expect(page).toContain('color-scheme:light');
    expect(page).not.toContain('prefers-color-scheme');
    expect(page).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
    // The records: the connection, the system supplied beside the sizing, and every serial.
    for (const fact of [
      data.pack.projectNo,
      'Jaipur Vidyut Vitran Nigam',
      '210987654321',
      '10.00 kW, fixed at feasibility',
      'ALMM-II-2024-0187',
      'Hot-dip galvanised steel',
      '10 kWp, 25 panels',
      '10.00 kWp, 25 panels',
      ...data.pack.serials.map((s) => s.serialNo),
      words.requirements.sanctioned_load_letter,
      'Filed on 28-11-2026',
      words.notFiled,
      words.signatory,
      words.earthingDeclaration,
      words.structuralDeclaration,
    ]) {
      expect({ fact, printed: page.includes(escapeHtml(fact)) }).toEqual({ fact, printed: true });
    }
    expect(page).not.toContain(words.missing);
    expect(options.footerTemplate).toContain(data.company.brandName);
    expect(options.footerTemplate).toContain(data.pack.projectNo);
  });

  it('declares the earthing and the structure only on a gate after the installation', () => {
    const parts = (gate: SubsidyGateKey) => {
      const { html: page } = renderDiscomPack(fixtureDiscomPackPrint(2, gate));
      return {
        gate,
        newPages: page.match(/class="part"/g)?.length ?? 0,
        diagram: page.includes(words.sldHeading),
        earthing: page.includes(words.earthingHeading) || page.includes(words.earthingDeclaration),
        structural:
          page.includes(words.structuralHeading) || page.includes(words.structuralDeclaration),
      };
    };
    // Before anything is installed: the cover and the diagram only.
    expect(parts('portal_registration')).toEqual({
      gate: 'portal_registration',
      newPages: 1,
      diagram: true,
      earthing: false,
      structural: false,
    });
    expect(parts('feasibility')).toEqual({
      gate: 'feasibility',
      newPages: 1,
      diagram: true,
      earthing: false,
      structural: false,
    });
    // The net meter comes after the installation: both declarations, each signed.
    expect(parts('net_metering')).toEqual({
      gate: 'net_metering',
      newPages: 3,
      diagram: true,
      earthing: true,
      structural: true,
    });
    expect(SUBSIDY_GATE_KEYS.filter((gate) => declaresInstalled(gate))).toEqual(['net_metering']);
  });

  it('says how many inverters of what rating in plain words', () => {
    const data = fixtureDiscomPackPrint(2);
    const inverter = data.pack.lines.find((l) => l.category === 'inverter');
    if (!inverter) throw new Error('no inverter');
    inverter.qty = '2.000';
    inverter.specs = { kw: 5, phase: 'three' };
    const { html: page } = renderDiscomPack(data);
    expect(page).toContain('2 inverters of 5 kW each, three phase');
    expect(page).not.toContain('2 of 5 kW');
    inverter.qty = '1.000';
    expect(renderDiscomPack(data).html).toContain('5 kW, three phase');
  });

  it('escapes what the records hold instead of running it', () => {
    const data = fixtureDiscomPackPrint(2);
    data.pack.customerName = '<script>alert(1)</script> & Sons';
    data.pack.connection.discom = '<img src=x onerror=alert(1)>';
    const { html: page } = renderDiscomPack(data);
    expect(page).not.toContain('<script>alert');
    expect(page).not.toContain('<img src=x');
    expect(page).toContain(escapeHtml('<script>alert(1)</script> & Sons'));
  });

  it('prints "Not recorded yet" for each fact the records lack, and never the office’s list', () => {
    const data = fixtureDiscomPackPrint(2);
    data.pack.site = null;
    data.pack.connection = {
      discom: null,
      consumerNo: null,
      portalApplicationNo: null,
      sanctionedLoadKw: null,
      sanctionedLoadLocked: false,
    };
    data.pack.lines = data.pack.lines.filter((l) => l.category === 'solar_module');
    data.pack.sizing = null;
    data.pack.delivered = false;
    data.pack.serials = [];
    const t = printCopy();
    const facts = discomPackFacts(data, t);
    expect(facts.gaps).toEqual(
      expect.arrayContaining([
        { place: 'customer', name: words.village },
        { place: 'connection', name: words.consumerNo },
        { place: 'connection', name: words.sanctionedLoad },
        { place: 'order', name: words.categories.inverter },
        { place: 'order', name: words.categories.structure },
        { place: 'sizing', name: en.print.paperGaps.sizing },
      ]),
    );
    const { html: page } = renderDiscomPack(data);
    // The cells say so; the list of what to correct is the office's, shown before the pack is made.
    expect(page.split(words.missing).length - 1).toBeGreaterThan(3);
    expect(page).not.toContain('class="gaps"');
    expect(page).not.toMatch(/correct these records|prepare the pack again/i);
    expect(page).toContain(words.noneDelivered);
  });

  it('prints a document by its requirement and day only: no identity digit, no price', () => {
    const data = fixtureDiscomPackPrint(2);
    const { html: page } = renderDiscomPack(data);
    expect(page).toContain(words.requirements.identity_proof);
    // Nothing of an identity number: no group of four digits but the dates, PINs and serials it prints.
    const digits = page.replace(/<style>[\s\S]*?<\/style>/g, '').match(/\b\d{4}\b/g) ?? [];
    // The dates, the project's and the listing's numbers, the serials, and the diagram's namespace.
    const allowed = new Set(['2026', '0042', '1001', '1002', '0187', '2024', '2000']);
    expect(digits.filter((d) => !allowed.has(d))).toEqual([]);
    expect(page).not.toContain('₹');
    expect(page).not.toMatch(/\b(price|rate|cost|amount)\b/i);
  });
});
