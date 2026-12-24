// How far apart two colours look, for the chart colours (docs/08-design-system.md §2.4): the distance in
// OKLab (Björn Ottosson, 2020) times 100, where 0 is the same colour, for full colour sight and for
// the two kinds of red-green colour-blindness, simulated with the published transforms of Machado,
// Oliveira and Fernandes (2009) at full severity.

import { hexToLinear } from './contrast';

/** Full colour sight, or one of the two kinds of red-green colour-blindness. */
export type Sight = 'full' | 'protan' | 'deutan';

type Triple = readonly [number, number, number];

const SIMULATED: Record<Exclude<Sight, 'full'>, readonly [Triple, Triple, Triple]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function toOklab(hex: string, sight: Sight): Triple {
  let rgb: Triple = hexToLinear(hex);
  if (sight !== 'full') {
    const [r, g, b] = SIMULATED[sight];
    rgb = [clamp(dot(r, rgb)), clamp(dot(g, rgb)), clamp(dot(b, rgb))];
  }
  const lms: Triple = [
    Math.cbrt(dot([0.4122214708, 0.5363325363, 0.0514459929], rgb)),
    Math.cbrt(dot([0.2119034982, 0.6806995451, 0.1073969566], rgb)),
    Math.cbrt(dot([0.0883024619, 0.2817188376, 0.6299787005], rgb)),
  ];
  return [
    dot([0.2104542553, 0.793617785, -0.0040720468], lms),
    dot([1.9779984951, -2.428592205, 0.4505937099], lms),
    dot([0.0259040371, 0.7827717662, -0.808675766], lms),
  ];
}

/** The distance between two colours for one kind of sight, 0 being the same colour. */
export function colourDistance(a: string, b: string, sight: Sight = 'full'): number {
  const [l1, a1, b1] = toOklab(a, sight);
  const [l2, a2, b2] = toOklab(b, sight);
  return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * The least distance two chart colours that stand side by side may have: 15 for full colour sight,
 * 8 with red-green colour-blindness (docs/08-design-system.md §2.5).
 */
export const DISTANCE_MINIMUMS = { full: 15, redGreen: 8 } as const;
