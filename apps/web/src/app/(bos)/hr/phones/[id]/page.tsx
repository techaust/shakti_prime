import { IdSchema } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listMobileDevices, listPhonePeople } from '../../../../../actions/field';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { PersonPhones } from '../../../../../components/users/person-phones';
import { PageMessages } from '../../../../../i18n/client-messages';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';
import { PHONES_HREF } from '../../../../../screens/staff';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('hr-phones'), (await getTranslations('hr.phones'))('title'));
}

/**
 * People › Phones, one person's (fu-phone-empty): their phones as their page in Admin › People shows
 * them, for a manager of their company who may sign them out and opens nothing else of that page. A
 * person with no phone, or of no company being viewed, is not found.
 */
export default async function PersonPhonesPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access } = await screenAccess(navRequires('hr-phones'));
  const { id } = await params;
  if (!IdSchema.safeParse(id).success) notFound();
  const [t, people, phones] = await Promise.all([
    getTranslations('hr.phones'),
    listPhonePeople({ userId: id, limit: 1 }),
    listMobileDevices({ userId: id }),
  ]);
  const back = { href: PHONES_HREF, label: t('title') };
  const failure = firstFailure(people);
  if (failure !== undefined || !people.ok) {
    return (
      <Page title={t('title')} back={back} width="detail">
        {failure === undefined ? null : <ReadFailed title={t('failed')} failure={failure} />}
      </Page>
    );
  }
  const [person] = people.data.items;
  if (person === undefined) notFound();
  const names = companyNames(access);
  return (
    <Page
      title={person.name}
      {...(principal.entityIds.length > 1
        ? { description: person.entityIds.map((e) => names[e] ?? String(e)).join(', ') }
        : {})}
      back={back}
      width="detail"
    >
      <PageMessages page="/hr/phones/[id]">
        <PersonPhones
          name={person.name}
          data={phones.ok ? phones.data : undefined}
          failure={firstFailure(phones)}
        />
      </PageMessages>
    </Page>
  );
}
