import { voiceCommandRoute } from '../../../../../voice/command';
import { commandRouteDeps } from '../../../../../voice/route-deps';

export const dynamic = 'force-dynamic';

/**
 * `POST /api/v1/voice/command` (docs/06-api.md §3.1, VC1): the voice worker files one spoken
 * request of a live Command session, with the session's voice token, as proposals the person
 * confirms on `/voice`. Nothing runs from it.
 */
export function POST(request: Request): Promise<Response> {
  return voiceCommandRoute(request, commandRouteDeps());
}
