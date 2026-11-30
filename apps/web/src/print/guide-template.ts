// A role's one-page guide (HP1, docs/03-roadmap-appendix/phase7.md §4, BLUEPRINT §15): the guide's
// Markdown from `apps/web/help/guides`, read into blocks by the help's own reader and printed
// through the escaping builder, so no character of a guide becomes markup. Always light, Inter
// embedded, one A4 page (ADR 0009); the help panel downloads it for people of that role.
import type { HelpBlock, HelpInline } from '../help/markdown';
import { printCopy } from './copy';
import { html, trusted, type Html } from './html';
import type { PrintDocument } from './quote-template';
import { baseCss, lightColor, interFontFaces, type TemplateOptions } from './styles';

export interface GuidePrint {
  /** The guide's own `#` title. */
  title: string;
  blocks: readonly HelpBlock[];
}

const MARGIN = { top: '14mm', right: '15mm', bottom: '16mm', left: '15mm' };

const css = `
.head{padding-bottom:8px;border-bottom:2px solid var(--accent);margin-bottom:10px;}
.brand{color:var(--text-muted);margin:0 0 2px;}
h1{font-size:20px;line-height:28px;}
h2{font-size:14px;line-height:20px;color:var(--accent-text);margin:12px 0 2px;}
h3{font-size:13px;line-height:18px;margin:8px 0 2px;}
p{margin:0 0 6px;}
ul,ol{margin:0 0 6px;padding-left:18px;}
li{margin:0 0 2px;}
strong{font-weight:590;}
`;

/** A run of a line: words, bold words, and a link's words with the screen it names. */
function run(part: HelpInline): Html {
  if (part.kind === 'bold') return html`<strong>${part.text}</strong>`;
  if (part.kind === 'link') return html`<strong>${part.text}</strong>`;
  return html`${part.text}`;
}

function line(content: readonly HelpInline[]): Html {
  return html`${content.map(run)}`;
}

function block(b: HelpBlock): Html {
  switch (b.kind) {
    case 'heading':
      return b.level === 3 ? html`<h3>${line(b.content)}</h3>` : html`<h2>${line(b.content)}</h2>`;
    case 'paragraph':
      return html`<p>${line(b.content)}</p>`;
    case 'list': {
      const items = b.items.map((item) => html`<li>${line(item)}</li>`);
      return b.ordered
        ? html`<ol>
            ${items}
          </ol>`
        : html`<ul>
            ${items}
          </ul>`;
    }
  }
}

function footer(): string {
  const t = printCopy();
  return html`<div
    style="width:100%;margin:0 15mm;display:flex;justify-content:space-between;font-family:Inter,system-ui,sans-serif;font-size:8pt;color:${lightColor('text-muted')};"
  >
    <style>
      ${trusted(interFontFaces().split('\n')[0] ?? '')}
    </style>
    <span>${t('guide.footer')}</span>
  </div>`.value;
}

export function renderGuide(guide: GuidePrint, options: TemplateOptions = {}): PrintDocument {
  const t = printCopy();
  const page = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta
          http-equiv="Content-Security-Policy"
          content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:"
        />
        <title>${guide.title}</title>
        <style>
          ${trusted(baseCss(options))}${trusted(css)}
        </style>
      </head>
      <body>
        <header class="head">
          <p class="brand">${t('guide.brand')}</p>
          <h1>${guide.title}</h1>
        </header>
        ${guide.blocks.map(block)}
      </body>
    </html>`;
  return {
    html: page.value,
    options: {
      format: 'A4',
      margin: MARGIN,
      headerTemplate: '<span></span>',
      footerTemplate: options.fonts === 'viewer' ? '<span></span>' : footer(),
    },
  };
}

/** The file a guide downloads as, its title kept to characters any file name and header take. */
export function guideFileName(title: string): string {
  return printCopy()('guide.fileName', { title: title.replace(/[^A-Za-z0-9 ,.-]/g, '').trim() });
}
