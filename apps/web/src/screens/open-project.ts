import type { ProjectViewDto } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getProject } from '../actions/projects';
import type { ActionResult } from '../actions/result';
import type { PageBack } from '../components/shell/page-header-parts';
import { navRequires } from '../nav';
import { screenAccess, screenTitle, type ScreenAccess } from './access';
import { projectView, type ProjectView } from './project-list';
import { projectRights, type ProjectRights } from './project-page';
import { projectHref } from './projects';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ProjectParams {
  entityId: string;
  projectId: string;
}

type Query = Record<string, string | string[] | undefined>;

/** One read of a project for its page, whose browser tab says its name too. */
const read = cache((entityId: number, projectId: string): Promise<ActionResult<ProjectViewDto>> =>
  getProject({ entityId, projectId }),
);

function refOf({ entityId: raw, projectId }: ProjectParams) {
  const entityId = Number(raw);
  const known =
    Number.isInteger(entityId) && entityId >= 1 && entityId <= 32_767 && UUID.test(projectId);
  return known ? { entityId, projectId } : undefined;
}

/** "Suresh Jat, Chomu": how every screen names a project. */
async function nameOf({ customerName, village }: ProjectViewDto): Promise<string> {
  const t = await getTranslations('projects');
  const name = customerName ?? t('noCustomer');
  return village === null ? name : t('list.namePlace', { name, place: village });
}

export interface OpenProject extends ScreenAccess {
  ids: { entityId: number; projectId: string };
  /** The view of the list the person came from, which the way back returns to. */
  from: ProjectView | undefined;
  query: Query;
  project: ActionResult<{ view: ProjectViewDto; name: string; rights: ProjectRights }>;
}

/**
 * The project an address names, for its page and its own pages. One the caller may not read, or an
 * address that names none, shows the not-found page.
 */
export async function openProject(
  params: Promise<ProjectParams>,
  searchParams: Promise<Query>,
): Promise<OpenProject> {
  const access = await screenAccess(navRequires('projects'));
  const [ids, query] = [refOf(await params), await searchParams];
  if (ids === undefined || !access.principal.entityIds.includes(ids.entityId)) notFound();
  const result = await read(ids.entityId, ids.projectId);
  if (!result.ok && ['project_missing', 'forbidden'].includes(result.error)) notFound();
  return {
    ...access,
    ids,
    query,
    from: projectView(query.from),
    project: result.ok
      ? {
          ok: true,
          data: {
            view: result.data,
            name: await nameOf(result.data),
            rights: projectRights(access.principal.id, access.can, result.data.project),
          },
        }
      : result,
  };
}

/** The browser tab says the project by name, or the screen's own when it cannot be read. */
export async function projectTitle(
  params: Promise<ProjectParams>,
  title?: (name: string) => string,
): Promise<Metadata> {
  const t = await getTranslations('projects');
  const ids = refOf(await params);
  const own = await screenTitle(navRequires('projects'), t('title'));
  // Somebody who may not open the screen gets the app's own name, and nothing is read for them.
  if (ids === undefined || own.title === undefined) return own;
  const result = await read(ids.entityId, ids.projectId);
  if (!result.ok) return own;
  const name = await nameOf(result.data);
  return { title: title === undefined ? name : title(name) };
}

/** The way back from one of a project's own pages: to the project, by its name. */
export function projectBack(
  { ids, from }: Pick<OpenProject, 'ids' | 'from'>,
  name: string,
): PageBack {
  return { href: projectHref(ids.entityId, ids.projectId, { from }), label: name };
}
