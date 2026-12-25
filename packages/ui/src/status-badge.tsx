import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/** Status badge (docs/08-design-system.md §6): a soft tint with the base status colour as text, 12 px.
 * Words too long for their place, as in large text, go on in a second line; from 768 px on, where a
 * table would give a state no more than its longest word, one of a few words keeps its line. */
export const statusBadgeVariants = cva(
  'inline-flex min-h-5 max-w-full items-center gap-1 rounded-sm px-1.5 text-caption font-medium',
  {
    variants: {
      tone: {
        neutral: 'bg-surface-2 text-text-muted',
        accent: 'bg-accent-soft text-accent-text',
        success: 'bg-success-soft text-success',
        warning: 'bg-warning-soft text-warning',
        danger: 'bg-danger-soft text-danger',
        info: 'bg-info-soft text-info',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type StatusTone = NonNullable<VariantProps<typeof statusBadgeVariants>['tone']>;

export function StatusBadge({
  tone,
  className,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof statusBadgeVariants>) {
  const sentence = typeof props.children === 'string' && props.children.length > 24;
  return (
    <span
      {...props}
      className={cn(
        statusBadgeVariants({ tone }),
        !sentence && 'md:max-w-none md:whitespace-nowrap',
        className,
      )}
    />
  );
}
