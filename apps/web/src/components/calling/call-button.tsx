'use client';

import { Button } from '@shakti/ui';
import { CallingIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { Key } from './key';
import type { LeadCall } from './use-lead-call';

/**
 * Call, for the page's header (docs/03-roadmap-appendix/phase2.md §6.3): one button, and `D`, on
 * every screen that calls. It rings the caller's own phone where the company has a line, and shows
 * the number where it has none. Not drawn where no call may be made.
 */
export function CallButton({
  call,
  main = false,
  keys,
}: {
  call: LeadCall;
  /** It is the page's one main button. */
  main?: boolean;
  /** The keys are on, so `D` is shown beside the word. */
  keys: boolean;
}) {
  const t = useTranslations('calling');
  if (call.way === 'none') return null;
  return (
    <Button
      variant={main ? 'primary' : 'secondary'}
      pending={call.pressing}
      disabled={call.waits}
      aria-keyshortcuts={keys ? 'D' : undefined}
      onClick={call.press}
    >
      <CallingIcon aria-hidden />
      {t('bar.dial')}
      {keys ? <Key>{t('keys.dial')}</Key> : null}
    </Button>
  );
}
