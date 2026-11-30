import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GrievanceContactList } from './grievance-contact-list';

// DP1 (review finding 10): no contact block shows until the client has named a grievance officer.
describe('GrievanceContactList', () => {
  const line = (c: { company: string; name: string; shownPhone: string }) =>
    `${c.company}: ${c.name}, ${c.shownPhone}`;

  it('shows nothing, not even its heading, while no officer is named', () => {
    expect(
      renderToStaticMarkup(
        <GrievanceContactList contacts={[]} line={line} heading={<h3>Grievance officers</h3>} />,
      ),
    ).toBe('');
  });

  it('shows each named officer on a line, the phone as people read it', () => {
    const html = renderToStaticMarkup(
      <GrievanceContactList
        contacts={[
          {
            entityId: 4,
            company: 'RCREF',
            name: 'Grievance officer',
            email: 'grievance@rcref.example',
            phone: '+919876543210',
          },
        ]}
        line={line}
        heading={<h3>Grievance officers</h3>}
      />,
    );
    expect(html).toContain('<h3>Grievance officers</h3>');
    expect(html).toContain('RCREF: Grievance officer, +91 98765 43210');
  });
});
