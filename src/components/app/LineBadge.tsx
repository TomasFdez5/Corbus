import type { NetworkRoute } from '@/domain/network';
import { cn } from '@/lib/utils';

const BADGE_CLASS =
  'inline-flex min-w-11 items-center justify-center rounded-sm px-1.5 font-heading leading-none font-bold tabular-nums ring-1 ring-line-ring ring-inset';

const SIZE_CLASS = {
  // Informative only (stop lists, trip legs): never a touch target on its own.
  sm: 'min-h-6 min-w-9 px-1 text-sm',
  md: 'min-h-8 text-base',
  lg: 'min-h-10 min-w-13 px-2 text-lg',
  // The line's own sheet: the number as big as on the printed one.
  xl: 'min-h-14 min-w-14 rounded-md px-2.5 text-2xl font-extrabold',
} as const;

type Props = {
  route: Pick<NetworkRoute, 'shortName' | 'color' | 'textColor'> | undefined;
  /** Shown when the route is unknown. */
  fallback?: string;
  size?: keyof typeof SIZE_CLASS;
  className?: string | undefined;
};

export default function LineBadge({ route, fallback = '?', size = 'md', className }: Props) {
  return (
    <span
      className={cn(
        BADGE_CLASS,
        SIZE_CLASS[size],
        // Muted colors only show for an unknown route: the inline line color overrides them.
        'shrink-0 bg-muted text-foreground',
        className,
      )}
      // Official line color is data from the GTFS, so it is the one place an inline color is allowed.
      style={route && { backgroundColor: route.color, color: route.textColor }}
    >
      <span className="sr-only">Línea </span>
      {route?.shortName ?? fallback}
    </span>
  );
}
