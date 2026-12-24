import type { PrivacyRequestDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';

/** The person of a case by name, and what tells them from another of the same name, as in the finder. */
export function useSubjectText({
  subject,
  subjectCustomer,
  subjectPhoneLast4,
}: Pick<PrivacyRequestDto, 'subject' | 'subjectCustomer' | 'subjectPhoneLast4'>) {
  const t = useTranslations('privacy');
  const customer =
    subjectCustomer === null
      ? undefined
      : subject.kind === 'employee'
        ? subjectCustomer
        : t('case.onCustomer', { name: subjectCustomer });
  const phone =
    subjectPhoneLast4 === null
      ? undefined
      : t('dialogs.phoneEnding', { digits: subjectPhoneLast4 });
  return {
    person:
      subject.name === null
        ? t('personHidden')
        : subject.name === ''
          ? t('personErased')
          : subject.name,
    known: [customer, phone].filter((x) => x !== undefined).join(', '),
  };
}
