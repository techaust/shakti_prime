import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';

/** Call, as the customer's own page rings (`tel:`): the phone's own dialler opens with the number. */
export async function CallButton({
  e164,
  name,
  main = false,
}: {
  e164: string;
  /** Who is rung, so that a screen reader tells the rows' buttons apart. */
  name: string;
  /** The page's main action, and not a row's button. */
  main?: boolean;
}) {
  const t = await getTranslations('paymentsDue');
  return (
    <Button asChild {...(main ? {} : { variant: 'secondary', size: 'sm' })}>
      <a href={`tel:${e164}`} aria-label={t('callName', { name })}>
        <CallIcon aria-hidden />
        {t('call')}
      </a>
    </Button>
  );
}
