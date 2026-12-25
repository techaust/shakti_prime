'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * A link from one page of these settings to another. With no signal it says so and the page stays
 * as it is, where a plain link would put the browser's own error page in its place.
 */
export function PageLink(props: ComponentProps<typeof Link>) {
  const t = useTranslations('settingsWork');
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        // Only `false` says so: a browser that cannot tell says that it is online.
        if (window.navigator.onLine) return;
        event.preventDefault();
        toast.error(t('offline'));
      }}
    />
  );
}
