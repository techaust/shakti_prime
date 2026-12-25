// A role's one-page guide (HP1, docs/03-roadmap-appendix/phase7.md §4, BLUEPRINT §15): the guide's
// Markdown from `apps/web/help/guides`, read into blocks by the help's own reader and printed
// through the escaping builder, so no character of a guide becomes markup. The page, its margins and
// its foot are every paper's (`paper.ts`); it fits one A4 page (ADR 0009). The help
// panel downloads it for people of that role.
import type { HelpBlock, HelpInline } from '../help/markdown';
import { printCopy } from './copy';
import { html, type Html } from './html';
import { paperDocument, type PrintDocument } from './paper';
import type { TemplateOptions } from './styles';

export interface GuidePrint {
  /** The guide's own `#` title. */
  title: string;
  blocks: readonly HelpBlock[];
}

const css = `
.guide{font-size:15px;line-height:22px;}
.guide header{padding-bottom:10px;border-bottom:2px solid var(--text);margin-bottom:10px;}
.guide h1{font-size:21px;line-height:28px;letter-spacing:-0.015em;}
.guide h2{font-size:16px;line-height:24px;margin:14px 0 2px;break-after:avoid;}
.guide h3{font-size:15px;line-height:22px;margin:8px 0 2px;}
.guide p,.guide ul,.guide ol{margin:0 0 6px;}
.guide ul,.guide ol{padding-left:20px;}
.guide li{margin:0 0 2px;}
.guide .brand{color:var(--text-muted);margin:0 0 2px;}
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

export function renderGuide(guide: GuidePrint, options: TemplateOptions = {}): PrintDocument {
  const t = printCopy();
  const body = html`<main class="guide">
    <header>
      <p class="brand">${t('guide.brand')}</p>
      <h1>${guide.title}</h1>
    </header>
    ${guide.blocks.map(block)}
  </main>`;
  return paperDocument({ title: guide.title, css, body, foot: t('guide.footer') }, options);
}

/** The file a guide downloads as, its title kept to characters any file name and header take. */
export function guideFileName(title: string): string {
  return printCopy()('guide.fileName', { title: title.replace(/[^A-Za-z0-9 ,.-]/g, '').trim() });
}
