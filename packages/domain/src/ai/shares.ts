// Shares as the promotion report and the demotions record them (AU1). Plain arithmetic with no
// import, so the commands a person undoes with (through `commands/agents/demotion.ts`) reach it
// without loading the action types, which import those commands.

/** A share kept to four places, or null with nothing to divide. */
export function shareOf(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 10_000) / 10_000;
}

/** A share as a percentage to two places, as the Activity log shows it. */
export function percentOf(share: number | null): number | null {
  return share === null ? null : Math.round(share * 10_000) / 100;
}
