import { mobilePushTokenRoute } from '../../../../../../auth/mobile-push-token';
import { defaultMobileDeps } from '../../../../../../auth/mobile-routes';

export const dynamic = 'force-dynamic';

/** F5: this phone's FCM token for alerts, or none (docs/06-api.md §3.1). */
export function POST(request: Request): Promise<Response> {
  return mobilePushTokenRoute(request, defaultMobileDeps());
}
