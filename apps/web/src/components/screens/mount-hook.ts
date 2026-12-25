import { act, createElement, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';

/** Lets every answer of an action reach React. */
const answers = () => new Promise((resolve) => setImmediate(resolve));

/**
 * The browser's window and document as far as React reads them to mount a part that draws nothing,
 * for the tests alone. `vi.unstubAllGlobals()` takes them away again.
 */
export function stubBrowser() {
  const attributes = new Set<string>();
  const document = Object.assign(new EventTarget(), {
    nodeType: 9,
    visibilityState: 'visible',
    activeElement: null,
    querySelector: () => null,
    documentElement: {
      hasAttribute: (name: string) => attributes.has(name),
      toggleAttribute: (name: string, on: boolean) => {
        if (on) attributes.add(name);
        else attributes.delete(name);
      },
    },
  });
  const visited: string[] = [];
  const visit = (address: string) => {
    visited.push(address);
  };
  const window = Object.assign(new EventTarget(), {
    event: undefined,
    HTMLIFrameElement: EventTarget,
    navigator: { onLine: true },
    location: {
      pathname: '/calling',
      search: '',
      assign: visit,
      replace: visit,
      reload: () => {
        visit('again');
      },
    },
  });
  Object.assign(document, { defaultView: window });
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  return { document, window, visited };
}

/**
 * Mounts a hook as a page does, with its effects, in a part that draws nothing: the tests run
 * without a browser, and what is drawn on the server alone runs no effect. Mounted twice first, as
 * React does in development.
 */
export async function mountHook<P, R>(hook: (props: P) => R, first: NoInfer<P>) {
  const { document, visited } = stubBrowser();
  const container = Object.assign(new EventTarget(), {
    nodeType: 1,
    tagName: 'DIV',
    namespaceURI: 'http://www.w3.org/1999/xhtml',
    ownerDocument: document,
    textContent: '',
  });
  const root = createRoot(container as unknown as HTMLElement);
  let latest: { value: R } | undefined;
  function Part({ props }: { props: P }): ReactNode {
    latest = { value: hook(props) };
    return null;
  }
  const render = (props: P) =>
    act(async () => {
      root.render(createElement(StrictMode, null, createElement(Part, { props })));
      await answers();
    });
  await render(first);
  return {
    /** The addresses the page went to; "again" for the one it was on. */
    visited,
    /** What the hook answered at the last render. */
    current: (): R => {
      if (latest === undefined) throw new Error('the hook was never drawn');
      return latest.value;
    },
    render,
    /** Runs `what` and waits until React has drawn what came of it. */
    act: (what: () => void) =>
      act(async () => {
        what();
        await answers();
      }),
    /** The page is left by a link. */
    leave: () =>
      act(async () => {
        root.unmount();
        await answers();
      }),
  };
}
