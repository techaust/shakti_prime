'use client';

import { Button } from '@shakti/ui';
import { CircleHelp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useEffectEvent } from 'react';
import { isHelpShortcut, otherDialogOpen } from '../../screens/help';
import { activeNavId, type ShellNavEntry } from '../shell/nav-entry';
import { preload, useShellPart } from '../shell/shell-part';
import { OPEN_HELP_EVENT } from './open-help';

/** The panel is not part of a page's first load: it is fetched when Help is first opened. */
const loadPanel = () => import('./help-panel').then((m) => m.HelpPanel);
const preloadPanel = preload(loadPanel);

/**
 * Help in the top bar (HP1, docs/03-roadmap-appendix/phase7.md §4): the button and the `?` key open
 * the help of the screen the person is on, in a panel from the right, with the feedback form and
 * their role's one-page guide. The key is the screen's own where it uses it
 * (`SCREENS_WITH_OWN_HELP_KEY`: Converting's list of keys); the button works everywhere. Below the
 * `md` breakpoint the button is hidden, since the top bar would no longer fit a phone's width, and
 * the account menu's "Help for this screen" opens the panel (`openHelp`); the key works on every
 * width. The screen comes from the menu the shell was given, never from `nav.ts`, which would put
 * every screen's entry in every page's first load.
 */
export function HelpButton({ nav }: { nav: readonly ShellNavEntry[] }) {
  const t = useTranslations('help');
  const { open, setOpen, show, draw } = useShellPart('help', loadPanel);
  const pathname = usePathname();
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isHelpShortcut(event, otherDialogOpen(), activeNavId(pathname, nav))) return;
    event.preventDefault();
    if (open) setOpen(false);
    else show();
  });
  const onOpen = useEffectEvent(show);

  useEffect(() => {
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_HELP_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_HELP_EVENT, onOpen);
    };
  }, []);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('open')}
        title={t('open')}
        aria-keyshortcuts="?"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="max-md:hidden"
        onPointerEnter={preloadPanel}
        onFocus={preloadPanel}
        onClick={show}
      >
        <CircleHelp aria-hidden />
      </Button>
      {draw({ open, onOpenChange: setOpen })}
    </>
  );
}
