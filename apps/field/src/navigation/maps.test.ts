import { directionsLinks, hasDirections, openDirections, type SitePlace } from './maps';

// F5 (docs/runs/phase4/f5-uploads-push.md point 8): Directions opens the phone's maps app at the
// site's point, or searches for its place names, never with an address line or a name.

const site = (over: Partial<SitePlace> = {}): SitePlace => ({
  village: 'Rampur',
  tehsil: 'Sanganer',
  district: 'Jaipur',
  pin: '302029',
  lat: null,
  lng: null,
  ...over,
});

describe('directionsLinks', () => {
  it('goes to the map point, labelled with the village', () => {
    expect(directionsLinks(site({ lat: 26.8123456, lng: 75.7654321 }))).toEqual({
      app: 'geo:26.812346,75.765432?q=26.812346,75.765432(Rampur)',
      web: 'https://www.google.com/maps/search/?api=1&query=26.812346,75.765432',
    });
  });

  it('goes to the point with no label when the site has no village', () => {
    expect(directionsLinks(site({ village: null, lat: 26.8, lng: 75.7 }))?.app).toBe(
      'geo:26.800000,75.700000?q=26.800000,75.700000',
    );
  });

  it('searches by village, tehsil, district and PIN when there is no point', () => {
    const query = encodeURIComponent('Rampur, Sanganer, Jaipur, 302029, India');
    expect(directionsLinks(site())).toEqual({
      app: `geo:0,0?q=${query}`,
      web: `https://www.google.com/maps/search/?api=1&query=${query}`,
    });
    expect(directionsLinks(site({ tehsil: ' ', pin: null }))?.app).toBe(
      `geo:0,0?q=${encodeURIComponent('Rampur, Jaipur, India')}`,
    );
  });

  it('offers nothing for a site with neither a point nor a place name', () => {
    const empty = site({ village: null, tehsil: null, district: '', pin: null });
    expect(hasDirections(empty)).toBe(false);
    expect(directionsLinks(empty)).toBeUndefined();
    expect(hasDirections(site())).toBe(true);
    expect(hasDirections({ ...empty, lat: 1, lng: 2 })).toBe(true);
  });
});

describe('openDirections', () => {
  it('opens the maps app', async () => {
    const opened: string[] = [];
    await expect(
      openDirections(site(), (url) => {
        opened.push(url);
        return Promise.resolve();
      }),
    ).resolves.toBe(true);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^geo:/);
  });

  it('falls back to the browser when no app takes the link, and says when neither opened', async () => {
    const opened: string[] = [];
    const noApp = (url: string) => {
      opened.push(url);
      return url.startsWith('geo:') ? Promise.reject(new Error('no app')) : Promise.resolve();
    };
    await expect(openDirections(site(), noApp)).resolves.toBe(true);
    expect(opened[1]).toMatch(/^https:\/\/www\.google\.com\/maps/);
    await expect(openDirections(site(), () => Promise.reject(new Error('none')))).resolves.toBe(
      false,
    );
  });
});
