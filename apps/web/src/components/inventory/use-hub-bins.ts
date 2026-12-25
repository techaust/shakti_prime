'use client';

import type { BinDto } from '@shakti/contracts';
import { useEffect, useState } from 'react';
import type { ActionResult } from '../../actions/result';
import { getHub } from '../../actions/stock-work';
import { useQuery } from '../screens/use-command';

/** A hub's bins come in pages; no hub a person works in has this many times a hundred. */
const PAGES_MAX = 20;

/** Every bin in use of one hub that a person puts stock in, by code. */
export async function readBins(hubId: string): Promise<ActionResult<BinDto[]>> {
  const bins: BinDto[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < PAGES_MAX; page += 1) {
    const answer = await getHub({ hubId, limit: 100, ...(cursor === undefined ? {} : { cursor }) });
    if (!answer.ok) return answer;
    bins.push(...answer.data.bins.filter((bin) => bin.kind !== 'transit'));
    if (answer.data.nextCursor === null) break;
    cursor = answer.data.nextCursor;
  }
  return { ok: true, data: bins };
}

/** The bins of the hub chosen in a form, read when it is chosen; undefined until they are here. */
export function useHubBins(hubId: string) {
  const [read, setRead] = useState<{ hubId: string; bins: BinDto[] }>();
  const { load, failure } = useQuery<BinDto[]>(hubId);
  useEffect(() => {
    if (hubId === '') return;
    load(
      () => readBins(hubId),
      (bins) => {
        setRead({ hubId, bins });
      },
    );
  }, [hubId, load]);
  return { bins: read?.hubId === hubId ? read.bins : undefined, failure };
}
