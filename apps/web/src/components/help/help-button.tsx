'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useEffect, useEffectEvent, useState } from 'react';
import { isHelpShortcut, otherDialogOpen } from '../../screens/help';
import { ShellIcon } from '../shell/shell-icon';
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
 * "Help for this screen" in the menu's sheet opens the panel (`openHelp`); the key works on every
 * width.
 */
export function HelpButton() {
  const t = useTranslations('help');
  const { open, setOpen, show, draw, waiting } = useShellPart('help', loadPanel);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  // Where the focus goes back to: the place the key was pressed at, or the phone's Menu button when
  // its menu, which is gone by then, opened the panel; else this button.
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const showFrom = (place: HTMLElement | null) => {
    setFrom(place);
    show();
  };
  const pathname = usePathname();
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isHelpShortcut(event, otherDialogOpen(), pathname)) return;
    event.preventDefault();
    if (open) setOpen(false);
    else showFrom(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  });
  const onOpen = useEffectEvent((event: Event) => {
    showFrom(
      event instanceof CustomEvent && event.detail instanceof HTMLElement ? event.detail : null,
    );
  });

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
        ref={setButton}
        variant="ghost"
        size="icon"
        aria-label={t('open')}
        title={t('open')}
        aria-keyshortcuts="?"
        aria-haspopup="dialog"
        aria-expanded={open}
        pending={waiting}
        className="max-md:hidden"
        onPointerEnter={preloadPanel}
        onFocus={preloadPanel}
        onClick={() => {
          showFrom(null);
        }}
      >
        <ShellIcon name="help" />
      </Button>
      {draw({
        open,
        onOpenChange: setOpen,
        returnFocusTo: () => [from, button],
      })}
    </>
  );
}
