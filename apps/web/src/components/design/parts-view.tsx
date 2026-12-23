import { getMessages } from 'next-intl/server';
import { ControlsPreview } from './controls-preview';
import { PartsGallery, WideParts } from './parts-gallery';
import { PANELS, panelOf, ThemeFrame } from './theme-frame';

/**
 * The shared parts of docs/08-design-system.md §6 in every state, in the four themes. A view of its
 * own on the design preview: with the tokens on one page they are longer than a browser can
 * picture on a phone, and past that length a picture check compares blank paper.
 */
export async function PartsView({ reply }: { reply: string | undefined }) {
  const { controls, parts } = (await getMessages()).design;
  const copy = { ...controls, beside: parts.beside, besideRow: parts.besideRow, fact: parts.fact };
  return (
    <>
      <WideParts reply={reply} />
      <div className="grid gap-6 xl:grid-cols-2">
        {PANELS.map(({ theme, contrast }) => {
          const panel = panelOf(theme, contrast);
          return (
            <ThemeFrame key={panel} theme={theme} contrast={contrast}>
              <PartsGallery panel={panel} />
              <ControlsPreview panel={panel} copy={copy} />
            </ThemeFrame>
          );
        })}
      </div>
    </>
  );
}
