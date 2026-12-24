import { defaultMobileDeps, mobileCheckRoute } from '../../../../../../auth/mobile-routes';

export const dynamic = 'force-dynamic';

/** Whether this phone's sign-in has ended, and whether it is to empty itself (docs/06-api.md §3.1). */
export function POST(request: Request): Promise<Response> {
  return mobileCheckRoute(request, defaultMobileDeps());
}
