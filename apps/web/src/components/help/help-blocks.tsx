import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { HelpBlock, HelpInline } from '../../help/markdown';
import { isHelpRoute } from '../../help/registry';

/**
 * A help file's blocks as React elements (HP1): headings, paragraphs, lists, bold words and links
 * to screens of the menu. Every word is a text child, so React escapes it: nothing in a help file
 * reaches the page as markup, and no HTML string is ever set. The panel's title is the file's
 * own `#` title, so `##` reads as the next heading level down and `###` below it.
 */
export function HelpBlocks({
  blocks,
  onNavigate,
}: {
  blocks: readonly HelpBlock[];
  /** Called when a link to a screen is followed (the panel closes). */
  onNavigate?: () => void;
}) {
  return (
    <div className="text-text flex flex-col gap-3 text-sm leading-6">
      {blocks.map((block, i) => (
        <Block key={i} block={block} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

function Block({ block, onNavigate }: { block: HelpBlock; onNavigate: (() => void) | undefined }) {
  switch (block.kind) {
    case 'heading':
      return block.level === 3 ? (
        <h4 className="font-medium">{runs(block.content, onNavigate)}</h4>
      ) : (
        <h3 className="pt-1 text-base font-semibold">{runs(block.content, onNavigate)}</h3>
      );
    case 'paragraph':
      return <p>{runs(block.content, onNavigate)}</p>;
    case 'list': {
      const items = block.items.map((item, i) => <li key={i}>{runs(item, onNavigate)}</li>);
      return block.ordered ? (
        <ol className="flex list-decimal flex-col gap-1 pl-5">{items}</ol>
      ) : (
        <ul className="flex list-disc flex-col gap-1 pl-5">{items}</ul>
      );
    }
  }
}

function runs(content: readonly HelpInline[], onNavigate: (() => void) | undefined): ReactNode[] {
  return content.map((run, i) => {
    if (run.kind === 'bold') return <strong key={i}>{run.text}</strong>;
    // A link only to a screen of the menu; any other target reads as its words.
    if (run.kind === 'link' && isHelpRoute(run.href)) {
      return (
        <Link
          key={i}
          href={run.href as Route}
          className="text-accent-text underline underline-offset-4"
          {...(onNavigate === undefined ? {} : { onClick: onNavigate })}
        >
          {run.text}
        </Link>
      );
    }
    return run.text;
  });
}
