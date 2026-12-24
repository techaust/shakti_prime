/**
 * What an answer says, without its ids: a random id can hold the digits of an amount by chance, so
 * a search for a cost that must not be there looks at everything else.
 */
export const withoutIds = (answer: unknown): string =>
  JSON.stringify(answer).replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    '<id>',
  );
