/** next-intl's small formatter, a file of its own dependency that `next.config.ts` gives this name. */
declare module 'next-intl-compiled-format' {
  import type { CompiledFormat } from '@/i18n/lenient-format';

  const format: CompiledFormat;
  export default format;
}
