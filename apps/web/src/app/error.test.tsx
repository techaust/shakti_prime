import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The screen's only hooks are the two translators; a key-echo stands in so the component can be
// called as a function and its button's handler read from the returned tree.
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const { default: ErrorScreen } = await import('./error');

/** Where `ScreenMessage` and plain elements hold what they show. */
interface Parts {
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}

/** The `onClick` of the element whose text is the retry key. */
function retryHandler(node: ReactNode): (() => void) | undefined {
  if (!isValidElement(node)) {
    if (Array.isArray(node)) {
      for (const child of node as ReactNode[]) {
        const found = retryHandler(child);
        if (found) return found;
      }
    }
    return undefined;
  }
  const props = (node as ReactElement<Parts & { onClick?: () => void }>).props;
  if (props.children === 'retry' && props.onClick) return props.onClick;
  return retryHandler([props.children, props.actions]);
}

/** Every catalogue key the tree shows. */
function keysShown(node: ReactNode): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(keysShown);
  if (!isValidElement<Parts>(node)) return [];
  const { title, children, actions } = node.props;
  return keysShown([title, children, actions]);
}

describe('the root error screen', () => {
  it('speaks of a reference only when there is one (F42)', () => {
    const shown = (error: Error & { digest?: string }) =>
      keysShown(ErrorScreen({ error, reset: vi.fn() }));
    expect(shown(new Error('x'))).toEqual(['title', 'bodyNoReference', 'retry', 'home']);
    expect(shown(Object.assign(new Error('x'), { digest: '2485719236' }))).toEqual([
      'title',
      'body',
      'reference',
      'retry',
      'home',
    ]);
  });

  it('reads the screen again from the server when Try again is pressed', () => {
    const reset = vi.fn();
    const retry = vi.fn();
    const tree = ErrorScreen({ error: new Error('x'), reset, retry });
    retryHandler(tree)?.();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it('falls back to clearing the error when the framework gives no retry', () => {
    const reset = vi.fn();
    const tree = ErrorScreen({ error: new Error('x'), reset });
    retryHandler(tree)?.();
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe('the two screens that are in the first load of every page', () => {
  // Next.js's own link would come a second and a third time to every page: 3 kB for each of these.
  it.each(['error.tsx', 'not-found.tsx'])('%s goes home by a plain link', (file) => {
    const source = readFileSync(path.join(import.meta.dirname, file), 'utf8');
    expect(source).not.toMatch(/from 'next\/link'/);
    expect(source).toMatch(/<a\s+href="\/home"/);
  });
});
