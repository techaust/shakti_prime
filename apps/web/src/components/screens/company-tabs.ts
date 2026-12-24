/**
 * What the tabs of one browser tell each other about the company in view, which is a cookie they
 * share (docs/07-security.md §3.1). A message says only that it is worth asking the server: the
 * cookie is the truth, and a tab that slept may have missed any number of them.
 */

/** One company, or null for all of them. */
export type InView = number | null;

const NAME = 'shakti-company';
/** One for the tab, which so never hears itself. An old browser has none: it asks on its return. */
let channel: BroadcastChannel | undefined;

function open(): BroadcastChannel | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  return (channel ??= new BroadcastChannel(NAME));
}

/** Tells the other tabs which company this one now shows. */
export function tellTabs(company: InView): void {
  open()?.postMessage(company);
}

/** The company the person is choosing in this tab, until the page shows it. */
let choosing: { company: InView } | undefined;

/** Notes the company this tab is on its way to; without one the change did not happen. */
export function chooseHere(to: { company: InView } | undefined): void {
  choosing = to;
}

/** Whether `company` is what the person chose in this tab, and not in another one. */
export function choseHere(company: InView): boolean {
  return choosing !== undefined && choosing.company === company;
}

/** What a save that was refused for the company says to the page (`useCommand()`). */
const LOOK = 'shakti:company-look';

/** Asks the page to look again which company is in view. */
export function lookAgain(): void {
  window.dispatchEvent(new Event(LOOK));
}

/**
 * Runs `look` whenever another company may be in view: another tab says so, this tab comes back to
 * the front, or a save was refused for it. `heard` is what the other tab said; without one the
 * tab only came back.
 */
export function onOtherCompany(look: (heard?: InView) => void): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  open()?.addEventListener(
    'message',
    (event: MessageEvent<InView>) => {
      look(event.data);
    },
    { signal },
  );
  const back = () => {
    if (document.visibilityState === 'visible') look();
  };
  document.addEventListener('visibilitychange', back, { signal });
  window.addEventListener(
    'pageshow',
    (event) => {
      // Back or Forward brought the page as it stood.
      if (event.persisted) look();
    },
    { signal },
  );
  window.addEventListener(LOOK, back, { signal });
  return () => {
    listeners.abort();
  };
}
