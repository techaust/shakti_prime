import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { ownDialPhone } from '../../actions/dialling';
import { companyNames, screenAccess } from '../../screens/access';
import { DialPhoneForm } from './dial-phone-form';

/**
 * The profile's section for the person's own calling phone, for whoever dials (`calls.dial`):
 * one number per company they work in, read here and saved by `DialPhoneForm`. Nothing for anyone
 * else.
 */
export async function DialPhoneSection() {
  const { principal, access, can } = await screenAccess();
  if (!can('calls.dial', 'own')) return null;
  const names = companyNames(access);
  const rows = (
    await Promise.all(
      principal.entityIds.map(async (entityId) => ({
        entityId,
        company: names[entityId] ?? String(entityId),
        result: await ownDialPhone({ entityId }),
      })),
    )
  ).flatMap((r) =>
    r.result.ok ? [{ entityId: r.entityId, company: r.company, phone: r.result.data }] : [],
  );
  if (rows.length === 0) return null;
  return (
    <div id="dial-phone" className="scroll-mt-20">
      <Section title={(await getTranslations('profile.dialPhone'))('heading')}>
        <DialPhoneForm rows={rows} />
      </Section>
    </div>
  );
}
