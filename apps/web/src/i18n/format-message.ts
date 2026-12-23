import formatCompiled from 'next-intl-compiled-format';
import { lenient } from './lenient-format';

/** What next-intl formats every message with in the build (`next.config.ts` puts it there). */
export default lenient(formatCompiled);
