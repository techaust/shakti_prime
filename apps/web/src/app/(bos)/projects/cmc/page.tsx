import { redirect } from 'next/navigation';
import { navRequires } from '../../../../nav';
import { screenAccess } from '../../../../screens/access';
import { projectsHref } from '../../../../screens/project-list';

/**
 * The maintenance contracts had a page of their own; they are a view of Projects now, and its
 * address goes on opening them, with the company and the state it names.
 */
export default async function CmcRegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await screenAccess(navRequires('projects-cmc'));
  const { company, state } = await searchParams;
  const view = projectsHref('contracts', { company });
  redirect(typeof state === 'string' ? `${view}&contracts=${encodeURIComponent(state)}` : view);
}
