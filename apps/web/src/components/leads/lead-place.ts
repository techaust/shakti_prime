/** "Bagru, Farmer Pumps, Shakti Supreme": the place, the work and the company under the name. */
export function leadPlace(
  lead: { village: string | null; pipelineName: string },
  company: string,
): string {
  return [lead.village, lead.pipelineName, company]
    .filter((part) => part !== null && part !== '')
    .join(', ');
}
