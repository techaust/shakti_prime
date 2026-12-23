import type { RequestContext } from '@shakti/db';

export type HomeCtx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
