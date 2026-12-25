import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';

/**
 * Says once why a setting every company shares cannot be changed from here, in place of buttons the
 * server would refuse (ADR 0016): choose All companies at the top, or ask an Executive who can.
 */
export function SharedNote({ canChooseAll }: { canChooseAll: boolean }) {
  const t = useTranslations('settingsWork');
  return (
    <div role="note">
      <NoticeBand
        tone="plain"
        title={t('sharedTitle')}
        detail={canChooseAll ? t('sharedChoose') : t('sharedAsk')}
      />
    </div>
  );
}
