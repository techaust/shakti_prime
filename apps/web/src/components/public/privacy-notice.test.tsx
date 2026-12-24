import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PrivacyNotice } from './privacy-notice';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'privacyNotice') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));

const officer = {
  entityId: 4,
  company: 'RCREF',
  name: 'Grievance officer',
  email: 'grievance@rcref.example',
  phone: '+919876543210',
};
const words = async (props: Parameters<typeof PrivacyNotice>[0]) => {
  const html = renderToStaticMarkup(await PrivacyNotice(props));
  return { html, text: html.replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ') };
};

describe('PrivacyNotice', () => {
  it('says since when it is in force only once the client has set the day', async () => {
    expect(WORKSHOP_DEFAULTS.privacy.noticeInForceOn).toBeNull();
    expect((await words({ contacts: [], inForceOn: null })).text).not.toContain('In force since');
    expect((await words({ contacts: [], inForceOn: '2027-01-15' })).text).toContain(
      'In force since 15-01-2027',
    );
  });

  it('gives every kind of record its own period', async () => {
    const { html } = await words({ contacts: [], inForceOn: null });
    const pairs = [...html.matchAll(/<dt[^>]*>(.*?)<\/dt>.*?<dd[^>]*>(.*?)<\/dd>/g)].map((m) => ({
      what: m[1],
      period: m[2]?.replaceAll(/<[^>]+>/g, ' ').trim(),
    }));
    const { items } = en.privacyNotice.sections.keep;
    expect(pairs.map((p) => p.what)).toEqual(Object.values(items).map((i) => i.what));
    for (const [i, item] of Object.values(items).entries()) {
      expect(pairs[i]?.period).toContain(item.period);
    }
  });

  it('leads to every part from both lists, and each part is there', async () => {
    const { html } = await words({ contacts: [], inForceOn: null });
    const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    const parts = [...html.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
    expect(parts).toHaveLength(8);
    expect(links).toEqual([...parts, ...parts]);
  });

  it('shows the officers once named, and no heading for them before', async () => {
    const heading = en.privacyNotice.contactsHeading;
    expect((await words({ contacts: [], inForceOn: null })).text).not.toContain(heading);
    const named = await words({ contacts: [officer], inForceOn: null });
    expect(named.text).toContain(heading);
    expect(named.html).toContain('mailto:grievance@rcref.example');
  });
});
