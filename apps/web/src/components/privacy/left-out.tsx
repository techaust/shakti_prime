import type { PrivacyItemDto, PrivacyRequestDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { privacyItemKey } from '../../screens/privacy';
import { ItemAbout, ItemEnquiry, ItemWords } from './item-parts';

/**
 * What an access case's copy leaves out because somebody else asked on the enquiry, or nobody can
 * say who did: each with what is known of who asked, so that whoever answers the person can judge.
 * The copy itself says only that there are some. Drawn on the server; nothing when there is none.
 */
export function CopyLeftOut({
  request,
  items,
  companies,
}: {
  request: PrivacyRequestDto;
  items: readonly PrivacyItemDto[];
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('privacy.copy');
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="case-left-out">
      <h3 id="case-left-out" className="font-medium">
        {t('leftOutTitle')}
      </h3>
      <p className="text-sm">{t('leftOut', { count: items.length })}</p>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li
            key={privacyItemKey(item)}
            className="border-border flex flex-col gap-1 border-b py-2 last:border-b-0"
          >
            <ItemAbout item={item} entityId={request.entityId} companies={companies} />
            {item.closed === null ? (
              <>
                <ItemWords item={item} />
                <ItemEnquiry item={item} />
              </>
            ) : (
              <p className="text-text-muted text-sm">{t('leftOutHidden')}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
