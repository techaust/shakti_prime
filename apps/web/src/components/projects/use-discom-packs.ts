'use client';

import type { DiscomPackDto } from '@shakti/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listDiscomPacks } from '../../actions/discom-packs';
import { useQuery } from '../screens/use-command';

const NONE: readonly DiscomPackDto[] = [];

/**
 * J10: the Subsidy tab's one read of its project's packs for the electricity company, every
 * gate's (each capped on its own), split by gate for the gate cards. Read again when `version`
 * changes (a gate moved, so a pack its sending asked for shows) and when a card asks (`refresh`,
 * once a pack being prepared is ready). A pack just prepared is shown at once (`add`).
 */
export function useDiscomPacks(entityId: number, projectId: string, version: string) {
  const [packs, setPacks] = useState<readonly DiscomPackDto[] | undefined>();
  const read = useQuery<{ packs: DiscomPackDto[] }>();
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const { load } = read;
  const refresh = useCallback(() => {
    load(
      () => listDiscomPacks({ entityId, projectId }),
      (data) => {
        if (mounted.current) setPacks(data.packs);
      },
    );
  }, [load, entityId, projectId]);

  useEffect(() => {
    refresh();
  }, [refresh, version]);

  const add = useCallback((pack: DiscomPackDto) => {
    setPacks((previous) => [pack, ...(previous ?? NONE)]);
  }, []);

  const byGate = useMemo(() => {
    const split = new Map<string, DiscomPackDto[]>();
    for (const pack of packs ?? NONE) {
      split.set(pack.gateId, [...(split.get(pack.gateId) ?? []), pack]);
    }
    return split;
  }, [packs]);

  /** A gate's packs, newest first; undefined until the first read answers. */
  const ofGate = useCallback(
    (gateId: string): readonly DiscomPackDto[] | undefined =>
      packs === undefined ? undefined : (byGate.get(gateId) ?? NONE),
    [packs, byGate],
  );

  return { ofGate, refresh, add, failure: read.failure };
}

export type DiscomPacksRead = ReturnType<typeof useDiscomPacks>;
