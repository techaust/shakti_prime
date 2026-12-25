import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';

/**
 * Call, by the name of the person whose number it rings: the customer's owner, on the lead the call
 * is logged on. The other people of a customer have no button of their own.
 */
export function CallPerson({ href, name }: { href: Route; name: string }) {
  const t = useTranslations('leadsList');
  return (
    <Button
      asChild
      size="sm"
      variant="secondary"
      // A long name breaks inside the button instead of widening the page.
      className="h-auto min-h-8 max-w-full min-w-0 shrink py-1 text-left whitespace-normal max-md:h-auto max-md:min-h-control-phone"
    >
      <Link href={href}>
        <CallIcon aria-hidden />
        <span className="min-w-0 break-words">{t('callName', { name })}</span>
      </Link>
    </Button>
  );
}
