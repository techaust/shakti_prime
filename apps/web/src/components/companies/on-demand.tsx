'use client';

import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useState, type ComponentType } from 'react';

/**
 * A dialog whose code comes when it is first opened, so that the page does not carry it. When the
 * code cannot come, as with no signal, the page stays as it is, says so and puts the dialog away
 * (`giveUp`); the next press asks for it again. `next/dynamic` throws instead, and the error screen
 * then takes the place of the page.
 */
export function onDemand<P extends object>(
  load: () => Promise<ComponentType<P>>,
  giveUp: (props: P) => void,
): ComponentType<P> {
  return function OnDemand(props: P) {
    const t = useTranslations('common');
    const [Loaded, setLoaded] = useState<ComponentType<P>>();
    const failed = useEffectEvent(() => {
      toast.error(t('openFailed'));
      giveUp(props);
    });
    useEffect(() => {
      let current = true;
      load().then(
        (component) => {
          if (current) setLoaded(() => component);
        },
        () => {
          if (current) failed();
        },
      );
      return () => {
        current = false;
      };
    }, []);
    return Loaded === undefined ? null : <Loaded {...props} />;
  };
}
