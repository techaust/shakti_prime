/** next-intl's small formatter, a file of its own dependency that `next.config.ts` gives this name. */
declare module 'next-intl-compiled-format' {
  const format: import('./lenient-format').CompiledFormat;
  export default format;
}
