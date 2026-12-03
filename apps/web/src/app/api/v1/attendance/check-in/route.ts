import { captureRouteDeps } from '../../../../../field-capture/route-deps';
import { checkInRoute } from '../../../../../field-capture/routes';

export const dynamic = 'force-dynamic';

/**
 * A check-in or check-out (docs/06-api.md §3.2): recorded with its distance, and marked for review
 * outside the geofence, never refused.
 */
export function POST(request: Request): Promise<Response> {
  return checkInRoute(request, captureRouteDeps());
}
