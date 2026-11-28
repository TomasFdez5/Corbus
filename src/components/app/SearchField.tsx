// The one text field of the app (search, filter, trip ends) and the button that looks like it.
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** The box of a field: the 3:1 control outline, 10 px radius, a ring while it has focus. */
export const FIELD_BOX =
  'flex min-h-12 items-center gap-2.5 rounded-lg border border-input bg-card px-3.5 focus-within:ring-3 focus-within:ring-ring';

/** The text of a field. */
export const FIELD_INPUT =
  'h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden';

type Props = {
  /** Accessible name; the visible text is the placeholder or `prefix`. */
  label: string;
  icon?: ReactNode;
  /** A visible word before the text ("Desde", "Hasta"). */
  prefix?: string;
  /** After the text (a clear button). */
  trailing?: ReactNode;
  className?: string;
  /** The `<input>`, with `FIELD_INPUT` as its class. */
  children: ReactNode;
};

export default function SearchField({ label, icon, prefix, trailing, className, children }: Props) {
  return (
    <label className={cn(FIELD_BOX, trailing !== undefined && 'pr-1', className)}>
      <span className="sr-only">{label}</span>
      {icon}
      {prefix !== undefined && (
        <span
          aria-hidden="true"
          className="w-14 shrink-0 text-base font-semibold text-muted-foreground"
        >
          {prefix}
        </span>
      )}
      {children}
      {trailing}
    </label>
  );
}
