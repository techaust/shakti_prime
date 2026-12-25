'use client';

import type { BoardSlotDto } from '@shakti/contracts';
import { Map as MapView, Marker, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { istTime } from '../../screens/schedule';

/**
 * The map of one day's visits (docs/03-roadmap-appendix/phase4.md §7.2, question 6 (a)): MapLibre
 * on the raster tiles the environment names (`SCHEDULE_MAP_TILE_URL`; its key lives in the
 * environment, never in the repository), shown only while the company's `schedule_map` flag is on.
 * This module and MapLibre load only when the map is opened. The map's worker is served from this
 * site, so the page's Content-Security-Policy keeps `worker-src 'self'`.
 */
export function DayMap({ tileUrl, points }: { tileUrl: string; points: readonly BoardSlotDto[] }) {
  const t = useTranslations('schedule.map');
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = holder.current;
    const first = points[0];
    // The board shows the map only for a day with a visit whose site has coordinates.
    if (element === null || first === undefined) return undefined;
    setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
    const style: StyleSpecification = {
      version: 8,
      sources: { tiles: { type: 'raster', tiles: [tileUrl], tileSize: 256 } },
      layers: [{ id: 'tiles', type: 'raster', source: 'tiles' }],
    };
    const map = new MapView({
      container: element,
      style,
      center: [first.lng ?? 0, first.lat ?? 0],
      zoom: 9,
      attributionControl: false,
    });
    const markers = points.map((p) => {
      const dot = document.createElement('span');
      dot.className = 'bg-accent border-surface block size-4 rounded-full border-2';
      dot.setAttribute('role', 'img');
      dot.setAttribute(
        'aria-label',
        t('marker', { name: p.customerName ?? p.projectNo, time: istTime(p.startsAt) }),
      );
      return new Marker({ element: dot }).setLngLat([p.lng ?? 0, p.lat ?? 0]).addTo(map);
    });
    if (points.length > 1) {
      const lngs = points.map((p) => p.lng ?? 0);
      const lats = points.map((p) => p.lat ?? 0);
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 40, maxZoom: 12, duration: 0 },
      );
    }
    return () => {
      for (const marker of markers) marker.remove();
      map.remove();
    };
  }, [tileUrl, points, t]);

  return (
    <div
      ref={holder}
      role="region"
      aria-label={t('label')}
      className="border-border h-80 w-full overflow-hidden rounded-md border"
    />
  );
}
