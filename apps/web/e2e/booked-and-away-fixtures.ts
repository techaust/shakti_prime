// What the journey of booking somebody who is away (`e2e/booked-and-away.spec.ts`) and its seed
// (`e2e/setup/booked-and-away.ts`) agree on. No database code here, so the journey runs inside the
// Linux snapshot container too. The people, the customer and the projects are this journey's own.
// Every name is made up.
import type { ProjectName } from './support/users';

export const AWAY_JOURNEY = {
  entityId: 2,
  company: 'Shakti Motor Pumps',
  customer: 'Bhanwari Devi',
  village: 'Govindgarh',
  /** Plans the visits of the company, and reads nobody's leave. */
  planner: { key: 'awayPlanner', name: 'Hemant Soni' },
  /** Goes on visits; asks for leave, changes role. */
  engineers: {
    'desktop-light': { key: 'awayEngineerLight', name: 'Omprakash Bairwa' },
    'desktop-dark': { key: 'awayEngineerDark', name: 'Sitaram Bairwa' },
    phone: { key: 'awayEngineerPhone', name: 'Kailash Bairwa' },
  },
  /** Goes in their place, and is then marked as left. */
  others: {
    'desktop-light': { key: 'awayOtherLight', name: 'Bajrang Nayak' },
    'desktop-dark': { key: 'awayOtherDark', name: 'Ghanshyam Nayak' },
    phone: { key: 'awayOtherPhone', name: 'Prahlad Nayak' },
  },
  /** What nobody who plans visits may read: the kind of the leave, and why. */
  leaveType: 'Bereavement of story five',
  reason: 'Rites for my grandmother in Pushkar',
  /** Mondays far off, so that no other journey's visits stand there, and as they are typed. */
  day: { 'desktop-light': '2045-03-06', 'desktop-dark': '2045-04-03', phone: '2045-05-01' },
  typedDay: { 'desktop-light': '06-03-2045', 'desktop-dark': '03-04-2045', phone: '01-05-2045' },
  /** The Friday before, a last day. */
  lastDay: { 'desktop-light': '03-03-2045', 'desktop-dark': '31-03-2045', phone: '28-04-2045' },
  /** The project each books its visit for. */
  projectId: {
    'desktop-light': '01990000-0000-7000-8000-0000e4a00201',
    'desktop-dark': '01990000-0000-7000-8000-0000e4a00211',
    phone: '01990000-0000-7000-8000-0000e4a00221',
  },
} as const satisfies Record<string, unknown> & { projectId: Record<ProjectName, string> };
