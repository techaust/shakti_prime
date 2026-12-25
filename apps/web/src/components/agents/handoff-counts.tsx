import type { ConciergeHandoffCountDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { formatCount } from '../../screens/format-count';

/**
 * The WhatsApp assistant's chats handed to the team, by reason and by whom; for a viewer who does
 * not read the activity log, a line saying who sees them.
 */
export async function HandoffCounts({
  handoffs,
}: {
  handoffs: readonly ConciergeHandoffCountDto[] | null;
}) {
  const t = await getTranslations('agents.shadowPack');
  const reasons = await getTranslations('activity.values.whatsappHandoffReason');
  return (
    <Section title={t('handoffsHeading')}>
      {handoffs === null ? (
        <p className="text-text-muted">{t('handoffsHidden')}</p>
      ) : handoffs.length === 0 ? (
        <p className="text-text-muted">{t('noHandoffs')}</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {(['assistant', 'person'] as const).map((by) => {
            const rows = handoffs.filter((h) => h.by === by);
            return rows.length === 0 ? null : (
              <Section key={by} level={3} title={t(`by.${by}`)}>
                <Facts
                  items={rows.map((h) => ({
                    id: h.reason,
                    label: reasons(h.reason),
                    value: formatCount(h.count),
                    numeric: true,
                  }))}
                />
              </Section>
            );
          })}
        </div>
      )}
    </Section>
  );
}
