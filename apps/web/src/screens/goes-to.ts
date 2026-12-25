/** The people a question goes to, any one of whom may answer it: "Asha or Vikram". */
export const anyOf = (names: readonly string[]): string =>
  new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(names);
