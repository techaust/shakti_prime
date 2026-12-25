import type { AbstractIntlMessages } from 'next-intl';
import en from '../../messages/en.json';
import { PANEL_FRAME_WORDS, type PanelWithWords } from './client-namespaces';

/**
 * The words of a panel that no page carries, for the answer that fills it: its group without the
 * frame's words, which every page has, and without those of the notification settings, a page's own.
 */
export function panelWords(group: PanelWithWords): AbstractIntlMessages {
  const elsewhere: readonly string[] = [...PANEL_FRAME_WORDS[group], 'settings'];
  return {
    [group]: Object.fromEntries(
      Object.entries(en[group]).filter(([name]) => !elsewhere.includes(name)),
    ),
  };
}
