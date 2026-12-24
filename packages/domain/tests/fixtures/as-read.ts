/**
 * A setting (a shift, a kind of leave, an office) as the form that changes it sends it back: the
 * whole row, with the time it was read at in the place of the row's own.
 */
export function asRead<T extends { updatedAt: string }>({ updatedAt, ...row }: T) {
  return { ...row, expectedUpdatedAt: updatedAt };
}
