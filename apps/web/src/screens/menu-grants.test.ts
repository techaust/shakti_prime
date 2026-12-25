import { grantsForRole } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { menuGrants, readsOwnProjects, staffMenu, visibleNav } from './menu-access';

const projects = (
  grants: Parameters<typeof menuGrants>[0],
  role: Parameters<typeof staffMenu>[1],
) => ({
  menu: JSON.stringify(staffMenu(grants, role)).includes('"/projects"'),
  tabs: visibleNav(grants).some((entry) => entry.href === '/projects'),
});

describe('Projects in the menu of whoever reads only the projects they are named on', () => {
  it('shows it to a Lead Converter once they are named on one, and not before', () => {
    const grants = grantsForRole('tele_caller_lc');
    expect(readsOwnProjects(grants)).toBe(true);
    expect(projects(menuGrants(grants, true), 'tele_caller_lc')).toEqual({
      menu: true,
      tabs: true,
    });
    expect(projects(menuGrants(grants, false), 'tele_caller_lc')).toEqual({
      menu: false,
      tabs: false,
    });
  });

  it('takes away nothing else, and nothing from whoever reads the company’s projects', () => {
    const converter = grantsForRole('tele_caller_lc');
    expect(menuGrants(converter, false)).toEqual(
      converter.filter((g) => g.key !== 'projects.read'),
    );
    for (const role of ['executive', 'general_manager', 'project_manager'] as const) {
      const grants = grantsForRole(role);
      expect(readsOwnProjects(grants)).toBe(false);
      expect(menuGrants(grants, false)).toBe(grants);
    }
  });
});
