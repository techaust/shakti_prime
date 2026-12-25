import type { ProjectViewDto, VisitContactDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatPhone } from '../../screens/format';
import { Directions } from '../projects/project-beside';

/** The customer beside a visit or its form: where, Call and Directions. */
export function CustomerBeside({
  view,
  contact,
  customer,
}: {
  view: Pick<ProjectViewDto, 'customerName' | 'village' | 'district' | 'mapPoint'>;
  /** Null for a reader who does not read the customer, undefined when it could not be read. */
  contact: VisitContactDto | undefined;
  /** The customer's page, for whoever reads the company's customers. */
  customer: Route | undefined;
}) {
  const t = useTranslations('schedule.visit');
  const page = useTranslations('projects.page');
  const noCustomer = useTranslations('schedule')('noCustomer');
  const name = view.customerName ?? noCustomer;
  const phone = contact?.phone;
  return (
    <Section
      title={t('customer')}
      link={customer === undefined ? undefined : <Link href={customer}>{t('openCustomer')}</Link>}
    >
      <p className="font-semibold break-words">{name}</p>
      {view.village === null ? null : (
        <p className="text-text-muted break-words">
          {view.district === null
            ? view.village
            : page('place', { village: view.village, district: view.district })}
        </p>
      )}
      {contact === undefined ? (
        <p className="text-text-muted">{t('contactFailed')}</p>
      ) : contact === null ? null : phone === null || phone === undefined ? (
        <p className="text-text-muted">{t('noPhone')}</p>
      ) : phone.mayCall ? null : (
        <p className="text-text-muted">{t('noCalls', { phone: formatPhone(phone.e164) })}</p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {phone?.mayCall === true ? (
          <Button asChild variant="secondary" size="sm">
            <a href={`tel:${phone.e164}`} aria-label={t('callName', { name })}>
              <CallIcon aria-hidden />
              {t('call')}
            </a>
          </Button>
        ) : null}
        {view.mapPoint === null ? null : <Directions point={view.mapPoint} name={name} size="sm" />}
      </div>
    </Section>
  );
}
