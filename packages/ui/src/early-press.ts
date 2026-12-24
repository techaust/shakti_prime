/** The mark on a button whose form was sent before the page could act on it. */
export const PRESSED_EARLY = 'data-pressed-early';

/** Where the script below keeps what was typed in a text area, which React writes over as it takes one over. */
export const TYPED_EARLY = 'typedEarly';

/**
 * The script that stands first in every page (`app/layout.tsx`), written into the HTML so that it
 * is there before any form is. A form of ours has no `method`, since the page's own code sends it;
 * pressed before that code has arrived, the browser would send it itself, with everything typed in
 * the address. This holds the press back for good and marks its button, which the kit's `Button`
 * presses again once it can act (`EarlyForm`).
 *
 * It lets three kinds of form go: one the page's code has already taken (`defaultPrevented`), one
 * that says how it is sent (`method`: a server action's own post, or a search kept in the address
 * on purpose) and one React keeps by itself (a `javascript:` address, `use-checked-form.ts`).
 */
export const HOLD_EARLY_PRESS = [
  'addEventListener("submit",function(e){',
  'var f=e.target,b=e.submitter,x;',
  // Whatever becomes of this press, the ones before it are over.
  `for(x of f.elements)x.removeAttribute("${PRESSED_EARLY}");`,
  'if(e.defaultPrevented||f.hasAttribute("method")||/^javascript:/.test(f.getAttribute("action")))return;',
  'e.preventDefault();',
  `if(b)b.setAttribute("${PRESSED_EARLY}","")`,
  '});',
  `addEventListener("input",function(e){var t=e.target;if(t.tagName=="TEXTAREA")t.${TYPED_EARLY}=t.value})`,
].join('');
