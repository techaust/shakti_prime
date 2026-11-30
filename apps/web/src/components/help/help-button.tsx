'use client';

import { Button } from '@shakti/ui';
import { CircleHelp } from 'lucide-react';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { isHelpShortcut, otherDialogOpen } from '../../screens/help';

/** The panel is not part of a page's first load: it is fetched when Help is first opened. */
const HelpPanel = dynamic(() => import('./help-panel').then((m) => m.HelpPanel));

function preloadPanel(): void {
  void import('./help-panel');
}

/**
 * Help in the top bar (HP1, docs/03-roadmap-appendix/phase7.md §4): the button and the `?` key open
 * the help of the screen the person is on, in a panel from the right, with the feedback form and
 * their role's one-page guide. The key is the screen's own where it uses it (Converting).
 */
export function HelpButton() {
  const t = useTranslations('help');
  const [open, setOpen] = useState(false);
  // Mounted from the first opening on, so the panel behaves like any sheet.
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isHelpShortcut(event, otherDialogOpen())) return;
      event.preventDefault();
      setWanted(true);
      setOpen((current) => !current);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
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
        onPointerEnter={preloadPanel}
        onFocus={preloadPanel}
        onClick={() => {
          setWanted(true);
          setOpen(true);
        }}
      >
        <CircleHelp aria-hidden />
      </Button>
      {wanted ? <HelpPanel open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
