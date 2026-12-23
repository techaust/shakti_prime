import { defaultMobileDeps, mobileSecondFactorRoute } from '../../../../../../auth/mobile-routes';

export const dynamic = 'force-dynamic';

/**
 * The authenticator code given again on the field app, every 12 hours for a person with an app,
 * with the phone's live refresh token; answers a new pair (docs/06-api.md §3.1, SR1-M1).
 */
export function POST(request: Request): Promise<Response> {
  return mobileSecondFactorRoute(request, defaultMobileDeps());
}
