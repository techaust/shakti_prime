import { clsx, type ClassValue } from 'clsx';
import { createTailwindMerge } from 'tailwind-merge';
import { classConfig } from './cn-classes';

const merge = createTailwindMerge(classConfig);

/** Joins class names; a later Tailwind class of the same kind wins over an earlier one. */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
