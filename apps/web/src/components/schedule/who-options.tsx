import { useTranslations } from 'next-intl';
import type { Assignee, Assignees } from '../../screens/schedule';

const GONE = { left: 'whoLeft', no_sign_in: 'whoNoSignIn', archived: 'whoArchived' } as const;

/** A person or a crew by name, with why no new visit is given to them. */
export function useWhoWords(): (one: Pick<Assignee, 'name' | 'gone'>) => string {
  const t = useTranslations('schedule.form');
  return ({ name, gone }) => (gone === undefined ? name : t(GONE[gone], { name }));
}

/**
 * The engineers and the crews of a `Select`, valued as `whoOf()` writes them; one who can go on no
 * new visit, and stands there because the visit is theirs, is marked.
 */
export function WhoOptions({ engineers, crews }: Assignees) {
  const t = useTranslations('schedule.form');
  const words = useWhoWords();
  return (
    <>
      <option value="">{t('whoChoose')}</option>
      {engineers.length === 0 ? null : (
        <optgroup label={t('engineers')}>
          {engineers.map((one) => (
            <option key={one.id} value={`e:${one.id}`}>
              {words(one)}
            </option>
          ))}
        </optgroup>
      )}
      {crews.length === 0 ? null : (
        <optgroup label={t('crews')}>
          {crews.map((one) => (
            <option key={one.id} value={`c:${one.id}`}>
              {words(one)}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
