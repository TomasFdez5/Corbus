// Every screen is a history entry kept in the URL hash, so the system back button and shared
// links work.
import { useEffect, useState } from 'react';

import { formatHash, openingView, parseHash, type AppHash } from '@/domain/appHash';

/** A screen: everything the hash keeps but the selected line. */
export type Nav = Omit<AppHash, 'line'>;

type HashNav = {
  /** The hash the page was opened with. */
  initial: AppHash;
  hash: AppHash;
  /** Shows a screen; the selected line is dropped unless given, so it never leaks into others. */
  navigate: (next: Nav & { line?: string | null }, mode?: 'push' | 'replace') => void;
  /** Back to the previous screen: the browser's history when we put it there. */
  goBack: (fallback: Nav) => void;
};

export function useHashNav(): HashNav {
  const [initial] = useState(() => parseHash(window.location.hash));
  const [hash, setHash] = useState<AppHash>(() => ({ ...initial, view: openingView(initial) }));

  const navigate: HashNav['navigate'] = (next, mode = 'push') => {
    const state = { line: null, ...next };
    const url = formatHash(state) || window.location.pathname;
    if (mode === 'push') window.history.pushState({ corbus: true }, '', url);
    else window.history.replaceState(window.history.state, '', url);
    setHash(state);
  };

  const goBack: HashNav['goBack'] = (fallback) => {
    const state: unknown = window.history.state;
    if (typeof state === 'object' && state !== null && 'corbus' in state) window.history.back();
    else navigate(fallback, 'replace');
  };

  useEffect(() => {
    const listener = (): void => {
      const next = parseHash(window.location.hash);
      setHash({ ...next, view: openingView(next) });
    };
    window.addEventListener('popstate', listener);
    return () => {
      window.removeEventListener('popstate', listener);
    };
  }, []);

  return { initial, hash, navigate, goBack };
}
