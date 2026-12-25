import {
  guideFor,
  GUIDES,
  ROLE_GUIDES,
  STAFF_ROLE_KEYS,
  type PermissionKey,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../nav';
import { visibleNav } from '../screens/menu-access';
import { helpFor, parseHelp, plainText, type HelpBlock, type HelpInline } from './markdown';
import { helpReader, isHelpMark } from './reader';
import { GENERAL_HELP, helpScreenHref, helpScreenOf, HELP_SCREENS, isHelpRoute } from './registry';

const HELP = join(import.meta.dirname, '..', '..', 'help');
const source = (file: string) => readFileSync(join(HELP, file), 'utf8');

/** Every help file in the folder, by its name under `help/`. */
const files = [
  ...readdirSync(HELP).filter((f) => f.endsWith('.md')),
  ...readdirSync(join(HELP, 'guides')).map((f) => join('guides', f)),
];

/** The words a line on doing something starts with. */
const WORK =
  /^(?:Add|Adjust|Approve|Archive|Assign|Book|Cancel|Change|Choose for|Close|Confirm|Copy|Correct|Count|Decide|Draft|Edit|Enter|Export|Give|Hand|Identify|Link|Log|Make|Mark|Merge|Move|Pick|Post|Print|Propose|Publish|Put|Raise|Receive|Record|Reject|Release|Remove|Renew|Retire|Review|Save|Send|Set|Start|Stop|Turn down|Write off)\b/;

/**
 * The lines that need no mark, since whoever opens their screen may do what they say: each was held
 * against the command's own permission. A new line is marked, or joins them once it was too.
 */
const EVERYBODYS: readonly string[] = [
  'admin-agents: Stop one agent',
  'ask: Start a new conversation for a new subject',
  'calling: Set a callback when the customer asks you to call again',
  'converters: Make a person a Lead Converter',
  'converters: Set how many open leads each converter may hold',
  'converting: Send a quote to the customer',
  'dealer-credit: Enter what a dealer owes on a day',
  "dealer-credit: Set a dealer's credit limit and days to pay",
  'duplicates: Mark a pair Not the same when they are different people or businesses',
  'duplicates: Merge two records that are the same',
  'finance-ageing: Start with the payments that are more than 30 days late',
  'finance-expenses: Approve on the list itself when every spend of a claim is within its limit',
  'finance-expenses: Turn down a claim with a reason the person can read',
  'finance-job-costs: Start with the jobs over their budget',
  'general: Send feedback from this panel when something is hard to use',
  'hr-attendance: Correct a day',
  'hr-attendance: Give a time in 24 hours',
  'hr-holidays: Add a holiday',
  'hr-incentive-rules: Stop a rule from a month you choose',
  'hr-leave-types: Add a kind of leave with its days a year',
  'hr-leave: Approve leave on the list',
  'hr-offices: Add an office or hub',
  'hr-salary-sheets: Make the sheet for a month from the 2nd of the next month',
  'hr-shifts: Add a shift with its start and end',
  'imports: Add the rows that are ready',
  'inbox: Approve a suggestion to carry it out as it is',
  'inbox: Change it first',
  'inbox: Reject it when it should not happen',
  'knowledge-playbook: Draft a new rule',
  "leads-new: Enter the customer's name and mobile number",
  'leads-new: Enter what the customer told you',
  'leads-new: Save',
  'leads-walk-in: Enter the name',
  'leads-walk-in: Record their consent to be called',
  'leads-walk-in: Save',
  'leads: Add a lead with Add lead',
  'messages: Hand a chat back to the assistant',
  'messages: Send a message template when the chat has been quiet for a day',
  'my-expenses: Add a receipt for each spend',
  'my-expenses: Copy a claim that was turned down into a new claim',
  'my-expenses: Save a claim for later',
  'my-expenses: Start a new claim and add each spend',
  'projects-documents: Reject a document',
  'projects-schedule: Cancel a booked visit still to come and its customer is told on WhatsApp',
  'projects-schedule: Confirm',
  "projects-schedule: Propose a visit for a project's step",
  'projects-schedule: Set up crews',
  'projects-subsidy: Cancel the project',
  "projects: Book engineers' visits on Visit schedule",
  'settings-tax: Add a rate for an HSN code or an item',
  'settings-tax: Enter rates only as your accountant gives them',
  "stock-valuation-checks: Correct a month's figures",
  'stock-valuation-checks: Record a month that has ended',
  'targets: Set a target for a caller or a team',
];

/** A part of a help file, by its heading, that is all for the holders of one grant. */
const OWN_PARTS: Readonly<Record<string, { part: string; grant: PermissionKey }>> = {
  'price-master': { part: 'Typing a price list', grant: 'pricing.write' },
};
const headingsOf = (blocks: readonly HelpBlock[]) =>
  blocks.flatMap((b) => (b.kind === 'heading' ? [plainText(b.content)] : []));

describe('the help registry (HP1)', () => {
  it('has a help file for every screen of the menu, and the general help', () => {
    const missing = NAV_ITEMS.filter((i) => !existsSync(join(HELP, `${i.id}.md`))).map((i) => i.id);
    expect(missing).toEqual([]);
    expect(existsSync(join(HELP, `${GENERAL_HELP}.md`))).toBe(true);
  });

  it('has no help file the registry does not name', () => {
    const named = new Set([
      ...HELP_SCREENS.map((s) => `${s}.md`),
      ...GUIDES.map((g) => join('guides', `${g}.md`)),
    ]);
    expect(files.filter((f) => !named.has(f))).toEqual([]);
  });

  it('keeps every help file and guide inside the subset, linking only to screens of the menu', () => {
    const problems = files.flatMap((f) =>
      parseHelp(source(f), isHelpRoute).problems.map((p) => `${f} ${p}`),
    );
    expect(problems).toEqual([]);
  });

  it('marks a line only with a permission or a part of Home, and no line of a guide', () => {
    const marks = files.flatMap((f) =>
      parseHelp(source(f), isHelpRoute).document.blocks.flatMap((b) =>
        b.kind === 'list' ? (b.only ?? []).flat().map((mark) => ({ f, mark })) : [],
      ),
    );
    expect(marks.filter(({ mark }) => !isHelpMark(mark))).toEqual([]);
    expect(marks.filter(({ f }) => f.startsWith('guides'))).toEqual([]);
  });

  it('tells each role of its own part of Home and of no other (F35)', () => {
    const { blocks } = parseHelp(source('home.md'), isHelpRoute).document;
    const parts = (role: StaffRoleKey) => {
      const list = helpFor(blocks, helpReader(grantsForRole(role), [role]), () => true)[2];
      // The first line, on the shortcuts, is everyone's.
      return list?.kind === 'list' ? list.items.slice(1).map((i) => plainText(i).slice(0, 14)) : [];
    };
    expect(Object.fromEntries(STAFF_ROLE_KEYS.map((role) => [role, parts(role)]))).toEqual({
      executive: ['Quotes, orders', 'The margin on '],
      general_manager: ['Leads waiting '],
      sales_team_lead: ["Your team's ta"],
      tele_caller_cc: ['Your calls due'],
      tele_caller_lc: ['The next steps'],
      store_manager: [],
      inventory_manager: [],
      project_manager: [],
      field_engineer: [],
      accounts: ["Dealers' order"],
      hr_admin: [],
    });
  });

  /** What a role reads in the help of a screen, as the panel shows it (`loadHelp()`). */
  const readBy = (role: StaffRoleKey, file: string) => {
    const grants = grantsForRole(role);
    const menu = visibleNav(grants).map((item): string => item.href);
    return {
      menu,
      blocks: helpFor(
        parseHelp(source(file), isHelpRoute).document.blocks,
        helpReader(grants, [role]),
        (href) => menu.includes(href),
      ),
    };
  };
  /** Every help file each role can come to: the general one and those of its menu. */
  const read = STAFF_ROLE_KEYS.flatMap((role) => [
    { role, id: GENERAL_HELP },
    ...visibleNav(grantsForRole(role)).map((item) => ({ role, id: item.id })),
  ]);

  it('gives every role, on every screen of its menu, links to its own screens alone (P9)', () => {
    const wrong = read.flatMap(({ role, id }) => {
      const { menu, blocks } = readBy(role, `${id}.md`);
      const lines = blocks.flatMap((b) => (b.kind === 'list' ? b.items : [b.content]));
      return lines
        .flat()
        .filter((run) => run.kind === 'link' && !menu.includes(run.href))
        .map((run) => `${role} on ${id}: ${run.text}`);
    });
    expect(wrong).toEqual([]);
  });

  it('leaves every role something it can do on every screen of its menu, under a heading (P9)', () => {
    const empty = read.flatMap(({ role, id }) => {
      const { blocks } = readBy(role, `${id}.md`);
      const lists = blocks.filter((b) => b.kind === 'list');
      const headings = headingsOf(blocks);
      const before = headingsOf(parseHelp(source(`${id}.md`), isHelpRoute).document.blocks);
      const own = OWN_PARTS[id];
      const theirs = own === undefined || grantsForRole(role).some((g) => g.key === own.grant);
      return lists.length > 0 &&
        headings.join() === before.filter((h) => theirs || h !== own.part).join()
        ? []
        : [`${role} on ${id}`];
    });
    expect(empty).toEqual([]);
  });

  it('tells no role of work that is not theirs: a line that starts with it names who may (P9)', () => {
    const open = read.flatMap(({ id }) =>
      parseHelp(source(`${id}.md`), isHelpRoute).document.blocks.flatMap((b) =>
        b.kind === 'list'
          ? b.items
              .filter((_, i) => (b.only?.[i] ?? []).length === 0)
              .map((item) => ({ id, text: plainText(item) }))
          : [],
      ),
    );
    const roles = (id: string) => new Set(read.filter((r) => r.id === id).map((r) => r.role)).size;
    const unmarked = open
      .filter(({ id, text }) => WORK.test(text) && roles(id) > 1)
      .map(({ id, text }) => `${id}: ${text.split(/[.,:]/)[0] ?? ''}`);
    expect([...new Set(unmarked)].sort()).toEqual([...EVERYBODYS].sort());
  });

  it.each([
    [
      'field_engineer',
      'projects',
      ['hold', 'manager and engineers', 'Visit schedule', 'Project steps'],
    ],
    ['tele_caller_cc', 'leads', ['Duplicates']],
    ['project_manager', 'leads', ['drag a card', 'Add a lead']],
    ['inventory_manager', 'customers', ['quote', 'note or a task']],
    ['store_manager', 'inventory-stock', ['Adjust', 'Move']],
    ['general_manager', 'admin-privacy', ['Log a case', 'erase them']],
    ['tele_caller_cc', 'my-leave', ['Approve']],
    ['store_manager', 'price-master', ['Set a price', 'Add or change', 'Approve the list']],
    ['general_manager', 'procurement', ['Receive opens']],
  ] as const)('tells a %s nothing on %s of %j (P9)', (role, id, words) => {
    const text = readBy(role, `${id}.md`)
      .blocks.flatMap((b) => (b.kind === 'list' ? b.items : [b.content]))
      .map(plainText)
      .join('\n');
    expect(text.length).toBeGreaterThan(80);
    for (const word of words) expect(text).not.toContain(word);
  });

  it("titles each screen's help with the screen's name in the menu", async () => {
    const nav = (await import('../../messages/en.json')).default.nav as Record<string, string>;
    for (const item of NAV_ITEMS) {
      expect(parseHelp(source(`${item.id}.md`), isHelpRoute).document.title, item.id).toBe(
        nav[item.label],
      );
    }
  });

  it('keeps each guide to one printed page', () => {
    for (const guide of GUIDES) {
      const words = source(join('guides', `${guide}.md`))
        .split(/\s+/)
        .filter(Boolean).length;
      // About as much as one A4 page holds at the guide's type size; the print journey prints each.
      expect(words, guide).toBeLessThanOrEqual(420);
    }
  });

  it('shows the help of the longest matching menu item, and the general help elsewhere', () => {
    expect(helpScreenOf('/leads')).toBe('leads');
    expect(helpScreenOf('/leads/new')).toBe('leads-new');
    expect(helpScreenOf('/leads/0199')).toBe('leads');
    expect(helpScreenOf('/admin/integrations/tally')).toBe('admin-tally');
    expect(helpScreenOf('/profile')).toBe(GENERAL_HELP);
    expect(helpScreenOf('/leadsx')).toBe(GENERAL_HELP);
    expect(helpScreenHref('leads-new')).toBe('/leads/new');
    expect(helpScreenHref(GENERAL_HELP)).toBe('/home');
  });

  it('gives every staff role but HR Admin a guide, and nobody else one', () => {
    for (const role of STAFF_ROLE_KEYS) {
      if (role === 'hr_admin') expect(guideFor(role)).toBeUndefined();
      else expect(GUIDES).toContain(guideFor(role));
    }
    expect(new Set(STAFF_ROLE_KEYS.map(guideFor).filter(Boolean))).toEqual(new Set(GUIDES));
    expect(guideFor('agent:triage')).toBeUndefined();
    expect(guideFor('system:workers')).toBeUndefined();
    expect(guideFor('toString')).toBeUndefined();
  });

  it('links each guide to screens every role it serves can open, or names the roles a line is for', async () => {
    const roles = (await import('../../messages/en.json')).default.roles as Record<string, string>;
    const problems: string[] = [];
    for (const guide of GUIDES) {
      const served = STAFF_ROLE_KEYS.filter((r) => ROLE_GUIDES[r] === guide);
      const opens = (role: StaffRoleKey, href: string) =>
        visibleNav(grantsForRole(role)).some((item) => item.href === href);
      const lines: HelpInline[][] = parseHelp(
        source(join('guides', `${guide}.md`)),
        isHelpRoute,
      ).document.blocks.flatMap((b) =>
        b.kind === 'list' ? b.items : b.kind === 'heading' ? [] : [b.content],
      );
      for (const line of lines) {
        const text = plainText(line);
        for (const run of line) {
          if (run.kind !== 'link') continue;
          const able = served.filter((r) => opens(r, run.href));
          if (able.length === served.length) continue;
          // A line for some of the roles names each of them, and only roles that can open it.
          const named = served.filter((r) => text.includes(roles[r] ?? r));
          if (able.length === 0 || named.length === 0 || named.some((r) => !able.includes(r))) {
            problems.push(`${guide}: ${run.href} (opened by ${able.join(', ') || 'none of them'})`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
