// The app's frame: header, data status, navigation (bottom bar on phones, tabs on desktop),
// the header of stacked screens and the toast.
import {
  ChevronLeft,
  BusFront,
  ChevronRight,
  List,
  Map as MapIcon,
  Moon,
  Navigation,
  RefreshCw,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import {
  isValidElement,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';

import { Button } from '@/components/ui/button';
import type { AppView } from '@/domain/appHash';
import { cn } from '@/lib/utils';

import type { Theme } from './mapView';

/** A tab of the navigation; "paradas" is the home. */
export type Tab = 'paradas' | Extract<AppView, 'lineas' | 'ir' | 'mapa'>;

export const FOCUS = 'focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none';
/** The one look of a tappable row of a RowList. */
const ROW =
  'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset';

/** "hace 45 s", "hace 3 min". */
function ago(seconds: number): string {
  return seconds < 60
    ? `Hace ${String(Math.floor(seconds))} s`
    : `Hace ${String(Math.floor(seconds / 60))} min`;
}

type SyncPillProps = {
  /** Seconds without updating, once too long (see staleSeconds); null while fresh. */
  stale: number | null;
  offline: boolean;
  onRefresh: () => void;
};

/**
 * Only once the numbers have gone 30 s without updating (staleSeconds), so a blip goes unnoticed:
 * small, it says why (no connection, or how old the data is) and a tap reloads.
 */
export function SyncPill({ stale, offline, onRefresh }: SyncPillProps) {
  if (stale === null) return null;
  return (
    <button
      type="button"
      className={cn('inline-flex min-h-11 shrink-0 items-center rounded-full', FOCUS)}
      onClick={onRefresh}
    >
      {/* The refresh icon is the tap cue; a visible "Actualizar" would crush the logo at 320 px. */}
      <span className="inline-flex items-center gap-1 rounded-full border border-input bg-card px-2.5 py-1 text-sm font-semibold whitespace-nowrap">
        <RefreshCw aria-hidden="true" className="size-3.5" />
        {offline ? 'Sin conexión' : ago(stale)}
        <span className="sr-only">. Actualizar</span>
      </span>
    </button>
  );
}

type TopBarProps = SyncPillProps & { theme: Theme; onTheme: () => void };

export function TopBar({ theme, onTheme, ...sync }: TopBarProps) {
  return (
    <header className="flex items-center gap-2 px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
      <p className="min-w-0 flex-1">
        <span className="block font-heading text-2xl leading-none font-extrabold tracking-tight">
          CorBus
        </span>
        <span className="mt-1 block truncate text-sm font-semibold text-muted-foreground">
          Autobuses de Córdoba
        </span>
      </p>
      <SyncPill {...sync} />
      <ThemeButton theme={theme} onTheme={onTheme} />
    </header>
  );
}

function ThemeButton({ theme, onTheme }: { theme: Theme; onTheme: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11"
      aria-label={theme === 'dark' ? 'Usar el modo claro' : 'Usar el modo oscuro'}
      onClick={onTheme}
    >
      {theme === 'dark' ? (
        <Sun aria-hidden="true" className="size-5" />
      ) : (
        <Moon aria-hidden="true" className="size-5" />
      )}
    </Button>
  );
}

type TabItem = { tab: Tab; label: string; icon: LucideIcon };

const TABS: readonly TabItem[] = [
  { tab: 'paradas', label: 'Paradas', icon: BusFront },
  { tab: 'lineas', label: 'Líneas', icon: List },
  { tab: 'ir', label: 'Cómo ir', icon: Navigation },
  { tab: 'mapa', label: 'Mapa', icon: MapIcon },
];
// The desktop map is always beside the panel, so it needs no tab there.
const DESKTOP_TABS = TABS.filter(({ tab }) => tab !== 'mapa');

type NavProps = { current: Tab; onTab: (tab: Tab) => void };

function TabLink({
  tab,
  current,
  onTab,
  className,
  children,
}: NavProps & { tab: Tab; className: string; children: ReactNode }) {
  return (
    <a
      href={tab === 'paradas' ? '#' : `#v=${tab}`}
      aria-current={tab === current ? 'page' : undefined}
      className={cn(className, FOCUS)}
      onClick={(event) => {
        event.preventDefault();
        onTab(tab);
      }}
    >
      {children}
    </a>
  );
}

/** Phones: four destinations at the bottom, always within thumb reach. */
export function BottomNav({ current, onTab }: NavProps) {
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {TABS.map(({ tab, label, icon: Icon }) => (
        <TabLink
          key={tab}
          tab={tab}
          current={current}
          onTab={onTab}
          className={cn(
            'flex min-h-11 flex-col items-center justify-center gap-0.5 text-sm',
            tab === current
              ? 'font-extrabold text-foreground'
              : 'font-semibold text-muted-foreground',
          )}
        >
          <span
            className={cn(
              'inline-flex h-7.5 w-14 items-center justify-center rounded-full',
              tab === current && 'bg-muted',
            )}
          >
            <Icon aria-hidden="true" className="size-5" />
          </span>
          {label}
        </TabLink>
      ))}
    </nav>
  );
}

/** Desktop: the same destinations as tabs on top of the panel. */
export function TopNav({ current, onTab }: NavProps) {
  return (
    <nav
      aria-label="Principal"
      className="mx-5 mb-2 hidden grid-cols-3 gap-1 rounded-xl bg-muted p-1 lg:grid"
    >
      {DESKTOP_TABS.map(({ tab, label, icon: Icon }) => (
        <TabLink
          key={tab}
          tab={tab}
          current={current}
          onTab={onTab}
          className={cn(
            'flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-base',
            tab === current
              ? 'bg-card font-extrabold text-foreground'
              : 'font-semibold text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
          {label}
        </TabLink>
      ))}
    </nav>
  );
}

type ScreenHeaderProps = { backLabel: string; onBack: () => void; actions?: ReactNode };

/** Header of a stacked screen: back on the left, secondary actions on the right. */
export function ScreenHeader({ backLabel, onBack, actions }: ScreenHeaderProps) {
  return (
    <header className="flex items-center gap-1 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1">
      <Button variant="ghost" className="gap-0.5 px-2" onClick={onBack}>
        <ChevronLeft aria-hidden="true" className="size-5" />
        {backLabel}
      </Button>
      <span className="flex-1" />
      {actions}
    </header>
  );
}

export function Toast({ message }: { message: string | null }) {
  return (
    <p
      role="status"
      className={cn(
        'fixed bottom-[calc(10rem+env(safe-area-inset-bottom))] left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-border bg-card px-4 py-3 text-base font-semibold text-foreground shadow-lg lg:bottom-6',
        message === null && 'sr-only',
      )}
    >
      {message}
    </p>
  );
}

/** Required by the NAP open-data licence (cite MITRAMS, raw vs. processed data); CorBus is not an official service. */
export function Attribution({ className }: { className?: string }) {
  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      Datos de Aucorsa vía el{' '}
      <a
        href="https://nap.transportes.gob.es/ConjuntoDato/Detail/1375"
        className={cn('underline underline-offset-2', FOCUS)}
      >
        Punto de Acceso Nacional
      </a>
      , datos explotados por CorBus.{' '}
      <a
        href="https://www.transportes.gob.es/"
        className={cn('underline underline-offset-2', FOCUS)}
      >
        Powered by MITRAMS
      </a>
      . CorBus es un proyecto personal sin ánimo de lucro: no es un producto de Aucorsa ni está
      afiliado ni respaldado por Aucorsa ni por el Ministerio.
    </p>
  );
}

/** A section's title: one look for every list and block of a screen. */
export function SectionTitle({
  as: Heading = 'h2',
  id,
  className,
  children,
}: {
  as?: 'h2' | 'h3';
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Heading id={id} className={cn('mb-3 text-sm font-semibold text-muted-foreground', className)}>
      {children}
    </Heading>
  );
}

/** The title of a whole screen: one size for every screen (the stop's name is the one exception). */
export function ScreenTitle({
  as: Heading = 'h1',
  className,
  children,
}: {
  as?: 'h1' | 'h2';
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <Heading className={cn('text-2xl leading-tight font-extrabold text-balance', className)}>
      {children}
    </Heading>
  );
}

/** The card that groups tappable rows (an `ItemRow` per `li`). */
export function RowList({
  ordered = false,
  className,
  id,
  'aria-label': ariaLabel,
  children,
}: {
  ordered?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  children: ReactNode;
}) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List
      id={id}
      aria-label={ariaLabel}
      className={cn(
        // The rule between rows sits on the items, which may wrap their button in other elements.
        'overflow-hidden rounded-xl border border-border bg-card [&>li+li]:border-t [&>li+li]:border-border',
        className,
      )}
    >
      {children}
    </List>
  );
}

type ItemRowProps = Omit<ComponentProps<'button'>, 'children' | 'type'> & {
  /** Before the text (a line badge, an icon). */
  leading?: ReactNode;
  /** After the text, before the chevron (a time, a distance). */
  trailing?: ReactNode;
  /** The chevron that says the row opens something; off for rows that only pick a value. */
  chevron?: boolean;
  children: ReactNode;
};

/** A tappable row of a RowList: the same height, padding and chevron wherever it appears. */
export function ItemRow({
  leading,
  trailing,
  chevron = true,
  className,
  children,
  ...props
}: ItemRowProps) {
  return (
    <button type="button" className={cn(ROW, className)} {...props}>
      {leading}
      <span className="min-w-0 flex-1">{children}</span>
      {trailing}
      {chevron && (
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}

/** The main line of a row. */
export function RowTitle({ children }: { children: ReactNode }) {
  return <span className="block text-base leading-snug font-semibold text-pretty">{children}</span>;
}

/** The secondary line of a row ("hacia Fátima · Parada 143"). */
export function RowMeta({ children }: { children: ReactNode }) {
  return <span className="mt-0.5 line-clamp-3 text-sm text-muted-foreground">{children}</span>;
}

type ListSectionProps = {
  title: string;
  heading?: 'h2' | 'h3';
  ordered?: boolean;
  children: ReactNode;
};

/** A titled card of rows (search results, lines, next stops). */
export function ListSection({
  title,
  heading = 'h2',
  ordered = false,
  children,
}: ListSectionProps) {
  return (
    <section aria-label={title}>
      <SectionTitle as={heading}>{title}</SectionTitle>
      <RowList ordered={ordered}>{children}</RowList>
    </section>
  );
}

/** Nothing to show yet: what it is and what to do, on the page, not in a box. */
export function EmptyState({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-3 text-base text-muted-foreground">
      {icon !== undefined && (
        <span aria-hidden="true" className="mt-0.5 shrink-0">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </p>
  );
}

type ScreenProps = {
  header: ReactNode;
  /** Actions pinned above the bottom navigation (phones) or below the content (desktop). */
  footer?: ReactNode;
  children: ReactNode;
  /** Accessible name of the main region. */
  label: string;
};

/** A screen of the panel: header, a scrolling main region and optional pinned actions. */
export function Screen({ header, footer, children, label }: ScreenProps) {
  // Only a stacked screen (the one with a back button) slides in; switching tabs just fades.
  const stacked = isValidElement(header) && header.type === ScreenHeader;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {header}
      <main
        id="contenido"
        tabIndex={-1}
        aria-label={label}
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto overscroll-contain px-5 pt-2 outline-none',
          // Room for the bottom navigation (and the action bar) so the last item is never hidden.
          footer
            ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-6'
            : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-6',
          'scroll-pb-[calc(10rem+env(safe-area-inset-bottom))] motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in-0',
          stacked && 'motion-safe:slide-in-from-right-6',
        )}
      >
        {children}
      </main>
      {footer !== undefined && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-3 gap-2 border-t border-border bg-background px-4 py-2.5 lg:static lg:inset-auto">
          {footer}
        </div>
      )}
    </div>
  );
}

/** Past this many pixels a drag on the handle folds or unfolds the sheet instead of a tap. */
const DRAG_THRESHOLD = 24;

type MapSheetProps = { ref: Ref<HTMLElement>; children: ReactNode };

/**
 * Phones: the detail over the bottom of the map. The handle folds it (tap or drag down) to see
 * more map, and unfolds it again (tap or drag up). Give it a `key` so new content opens unfolded.
 */
export function MapSheet({ ref, children }: MapSheetProps) {
  const [folded, setFolded] = useState(false);
  const dragRef = useRef<{ startY: number; moved: boolean } | null>(null);
  return (
    <section
      ref={ref}
      aria-label="Detalle"
      className="absolute inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 flex max-h-[62%] flex-col rounded-t-xl border-t border-border bg-card shadow-lg"
    >
      <button
        type="button"
        aria-expanded={!folded}
        aria-label={folded ? 'Mostrar el detalle' : 'Plegar el detalle para ver más mapa'}
        className={cn(
          'flex min-h-11 w-full shrink-0 touch-none items-center justify-center',
          FOCUS,
        )}
        onPointerDown={(event) => {
          dragRef.current = { startY: event.clientY, moved: false };
        }}
        onPointerUp={(event) => {
          if (!dragRef.current) return;
          const delta = event.clientY - dragRef.current.startY;
          if (Math.abs(delta) < DRAG_THRESHOLD) return;
          dragRef.current.moved = true;
          setFolded(delta > 0);
        }}
        onClick={() => {
          // A drag already decided; a tap (or the keyboard) toggles.
          if (dragRef.current?.moved !== true) setFolded((value) => !value);
          dragRef.current = null;
        }}
      >
        <span aria-hidden="true" className="h-1.5 w-11 rounded-full bg-border" />
      </button>
      <div
        className={cn(
          'flex min-h-0 flex-col gap-3 overscroll-contain px-4 pb-4',
          folded ? 'max-h-20 overflow-hidden' : 'overflow-y-auto',
        )}
      >
        {children}
      </div>
    </section>
  );
}
