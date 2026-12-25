'use client';

import type { CallerPresence } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useState } from 'react';
import { ownPresences, savePresence } from '../../actions/handover';
import { useSayError } from '../../i18n/use-error-words';
import { settle } from '../screens/settle';

interface Row {
  entityId: number;
  presence: CallerPresence;
  /** Nobody has set them to take qualified leads there, which are the ones they are given. */
  notSet: boolean;
}

/**
 * Whether the person takes new leads, in each company in view: read once their menu is open
 * (`ownPresences()`) and saved with each change (`crm.caller_profile.set_presence`). A change shows
 * at once; one that is refused goes back and says why.
 */
export function useOwnPresences(): {
  /** Undefined until they are read. */
  rows: readonly Row[] | undefined;
  failed: boolean;
  read: () => void;
  set: (entityId: number, presence: CallerPresence) => void;
} {
  const sayError = useSayError();
  const app = useTranslations('app');
  const [rows, setRows] = useState<readonly Row[] | undefined>();
  const [failed, setFailed] = useState(false);

  function ask() {
    void settle(ownPresences).then((result) => {
      if (result.ok) setRows(result.data);
      else setFailed(true);
    });
  }
  const start = useEffectEvent(ask);
  useEffect(() => {
    start();
  }, []);

  function read() {
    setFailed(false);
    setRows(undefined);
    ask();
  }

  function show(entityId: number, presence: CallerPresence) {
    setRows((all) => all?.map((row) => (row.entityId === entityId ? { ...row, presence } : row)));
  }

  function set(entityId: number, presence: CallerPresence) {
    const before = rows?.find((row) => row.entityId === entityId)?.presence;
    if (before === undefined || before === presence) return;
    show(entityId, presence);
    // One key for each change: the same change delivered twice is kept once.
    const key = crypto.randomUUID();
    void settle(() => savePresence({ entityId, presence }, key)).then((result) => {
      if (result.ok) return;
      show(entityId, before);
      toast.error(sayError(result.error, result.reference), {
        ...(result.reference === undefined
          ? {}
          : { description: app('reference', { reference: result.reference }) }),
      });
    });
  }

  return { rows, failed, read, set };
}
