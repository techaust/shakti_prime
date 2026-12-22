import { Linking } from 'react-native';

/**
 * F5 directions to a job's site (docs/runs/phase4/f5-uploads-push.md point 8): the phone's own
 * maps app opened by the person's own tap, at the site's map point labelled with its village, or
 * searching for its village, tehsil, district and PIN when it has no point. Never an address line
 * or a customer's name. The phone keeps a site's state as its GST code only, which no maps app
 * reads, so the search ends with the country instead.
 */
export interface SitePlace {
  village: string | null;
  tehsil: string | null;
  district: string | null;
  pin: string | null;
  lat: number | null;
  lng: number | null;
}

const words = (site: SitePlace): string[] =>
  [site.village, site.tehsil, site.district, site.pin]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part !== '');

/** Whether the site has anything to go to: a map point or a place name. */
export function hasDirections(site: SitePlace): boolean {
  return (site.lat !== null && site.lng !== null) || words(site).length > 0;
}

/** Six decimal places, about 10 cm: as precise as a phone's point means anything. */
const fixed = (n: number) => n.toFixed(6);

/**
 * The links for the site, the maps app's first and the browser's after: a `geo:` link at the point
 * labelled with the village, or a `geo:0,0?q=` search by the place's names; then Google Maps on
 * the web for a phone with no maps app. Nothing when the site has neither a point nor a name.
 */
export function directionsLinks(site: SitePlace): { app: string; web: string } | undefined {
  if (site.lat !== null && site.lng !== null) {
    const point = `${fixed(site.lat)},${fixed(site.lng)}`;
    const label = site.village?.trim() ?? '';
    return {
      app: `geo:${point}?q=${point}${label === '' ? '' : `(${encodeURIComponent(label)})`}`,
      web: `https://www.google.com/maps/search/?api=1&query=${point}`,
    };
  }
  const place = words(site);
  if (place.length === 0) return undefined;
  const query = encodeURIComponent([...place, 'India'].join(', '));
  return {
    app: `geo:0,0?q=${query}`,
    web: `https://www.google.com/maps/search/?api=1&query=${query}`,
  };
}

/**
 * Opens the site in the phone's maps app, or in the browser when no app takes the link.
 * `canOpenURL` is not used: Android 11's package visibility would need a `<queries>` entry.
 * Answers false when neither opened.
 */
export async function openDirections(
  site: SitePlace,
  open: (url: string) => Promise<unknown> = (url) => Linking.openURL(url),
): Promise<boolean> {
  const links = directionsLinks(site);
  if (links === undefined) return false;
  try {
    await open(links.app);
    return true;
  } catch {
    try {
      await open(links.web);
      return true;
    } catch {
      return false;
    }
  }
}
