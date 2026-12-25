import { Button, EmptyState } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

/** Why there is nobody to set a target for, by what the viewer can do about it. */
export type NobodyToTarget = 'make_team' | 'ask_executive' | 'not_in_team';

/** A target is set only for a team or a caller in one; whoever may make teams is told where. */
export function NobodyHere({ why }: { why: NobodyToTarget }) {
  const t = useTranslations('targets.nobody');
  const common = useTranslations('common');
  if (why === 'not_in_team') return <EmptyState message={common('notInTeam')} />;
  if (why === 'ask_executive') return <EmptyState message={t('askExecutive')} />;
  return (
    <EmptyState
      message={t('makeTeam')}
      action={
        <Button asChild>
          <Link href="/admin/teams">{t('openTeams')}</Link>
        </Button>
      }
    />
  );
}
