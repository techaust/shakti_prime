import type { PermissionGrant } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { visibleNav } from '../../screens/menu-access';

/**
 * The buttons of the Leads header, on the list and on the board: a new lead, and a customer who
 * stands at the counter. Each shows to a person whose grants open its screen, since neither is in
 * the menu.
 */
export async function leadsHeaderActions(grants: readonly PermissionGrant[]) {
  const t = await getTranslations('leads');
  const open = visibleNav(grants);
  const opens = (id: string) => open.some((screen) => screen.id === id);
  return {
    ...(opens('leads-new')
      ? {
          primary: (
            <Button asChild>
              <Link href="/leads/new">
                <AddIcon aria-hidden />
                {t('add')}
              </Link>
            </Button>
          ),
        }
      : {}),
    ...(opens('leads-walk-in')
      ? {
          secondary: (
            <Button asChild variant="secondary">
              <Link href="/leads/walk-in">{t('atCounter')}</Link>
            </Button>
          ),
        }
      : {}),
  };
}
