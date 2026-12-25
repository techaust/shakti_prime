import { Button } from '@shakti/ui';
import { AddIcon, LeaveIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ASK_LEAVE_HREF, NEW_CLAIM_HREF } from '../../screens/my-work';

// The two things a person starts from My work, each a page of its own.

export async function AskLeaveLink({ main = false }: { main?: boolean }) {
  const t = await getTranslations('myWork');
  return (
    <Button asChild {...(main ? {} : { variant: 'secondary' })}>
      <Link href={ASK_LEAVE_HREF}>
        <LeaveIcon aria-hidden />
        {t('askLeave')}
      </Link>
    </Button>
  );
}

export async function NewClaimLink() {
  const t = await getTranslations('myWork');
  return (
    <Button asChild>
      <Link href={NEW_CLAIM_HREF}>
        <AddIcon aria-hidden />
        {t('newClaim')}
      </Link>
    </Button>
  );
}
