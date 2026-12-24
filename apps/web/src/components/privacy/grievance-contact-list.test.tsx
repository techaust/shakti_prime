import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GrievanceContactList } from './grievance-contact-list';

// DP1 (review finding 10): an officer shows only once the client has named one, and nothing
// stands in for one until then.
describe('GrievanceContactList', () => {
  const officer = {
    entityId: 4,
    company: 'RCREF',
    name: 'Grievance officer',
    email: 'grievance@rcref.example',
    phone: '+919876543210',
  };

  it('shows nothing for no company', () => {
    expect(renderToStaticMarkup(<GrievanceContactList companies={[]} />)).toBe('');
  });

  it('shows a company whose officer is not named by its name alone', () => {
    const html = renderToStaticMarkup(
      <GrievanceContactList companies={[{ id: 1, name: 'Shakti Supreme', contact: undefined }]} />,
    );
    expect(html.replaceAll(/<[^>]+>/g, '')).toBe('Shakti Supreme');
    expect(html).not.toContain('<a');
  });

  it('gives a named officer an email and a phone link, the phone as people read it', () => {
    const html = renderToStaticMarkup(
      <GrievanceContactList
        companies={[
          { id: 1, name: 'Shakti Supreme', contact: undefined },
          { id: 4, name: 'RCREF', contact: officer },
        ]}
      />,
    );
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain('Grievance officer');
    expect(html).toContain('href="mailto:grievance@rcref.example"');
    expect(html).toContain('href="tel:+919876543210"');
    expect(html).toContain('+91 98765 43210');
    expect(html).not.toContain('For your personal details');
  });

  it('says what the named person is for when asked to, and of nobody else', () => {
    const html = renderToStaticMarkup(
      <GrievanceContactList
        role="For your personal details"
        companies={[
          { id: 1, name: 'Shakti Supreme', contact: undefined },
          { id: 4, name: 'RCREF', contact: officer },
        ]}
      />,
    );
    expect(html.match(/For your personal details/g)).toHaveLength(1);
  });
});
