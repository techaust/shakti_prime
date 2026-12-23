import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getMessages, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { ControlsGallery } from '../../../../components/design/controls-gallery';
import { PartsGallery, WideParts } from '../../../../components/design/parts-gallery';
import { PANELS, panelOf, ThemeFrame } from '../../../../components/design/theme-frame';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { screenAccess, screenTitle } from '../../../../screens/access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('design.parts');
  return screenTitle(navRequires('design'), t('title'));
}

/**
 * The shared parts of docs/08-design-system.md §6 in every state, in the four themes. A page of its
 * own beside `/design`: the two on one page are longer than a browser can picture on a phone, and
 * past that length the picture check would compare blank paper.
 */
export default async function DesignPartsPage() {
  await screenAccess(navRequires('design'));
  const [t, messages] = await Promise.all([getTranslations('design.parts'), getMessages()]);
  return (
    <Page
      title={t('title')}
      description={t('intro')}
      actions={
        <Button asChild variant="secondary">
          <Link href="/design">{t('toDesign')}</Link>
        </Button>
      }
    >
      <WideParts />
      <div className="grid gap-6 xl:grid-cols-2">
        {PANELS.map(({ theme, contrast }) => {
          const panel = panelOf(theme, contrast);
          return (
            <ThemeFrame key={panel} theme={theme} contrast={contrast}>
              <PartsGallery panel={panel} />
              <ControlsGallery panel={panel} copy={messages.design.controls} />
            </ThemeFrame>
          );
        })}
      </div>
    </Page>
  );
}
