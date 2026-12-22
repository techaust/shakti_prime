import { captureRouteDeps } from '../../../../field-capture/route-deps';
import { expensesRoute } from '../../../../field-capture/routes';

export const dynamic = 'force-dynamic';

/** An expense claim with its receipts, made and submitted for approval (docs/06-api.md §3.2). */
export function POST(request: Request): Promise<Response> {
  return expensesRoute(request, captureRouteDeps());
}
