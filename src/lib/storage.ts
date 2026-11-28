// localStorage can throw (private mode, storage disabled or full); the app then works without it.

const listeners = new Set<() => void>();

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
  // The `storage` event only reaches other tabs, so same-page readers are notified here.
  for (const listener of listeners) listener();
}

/** Subscribes to writes made through writeStorage in this page (useSyncExternalStore contract). */
export function subscribeStorage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
