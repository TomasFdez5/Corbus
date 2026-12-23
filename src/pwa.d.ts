// @vite-pwa/astro does not re-export these types, and pnpm keeps the package that has them out of
// reach. Only what the app uses.
declare module 'virtual:pwa-register/react' {
  export function useRegisterSW(options?: {
    /** Register now instead of waiting for the page's load event. */
    immediate?: boolean;
    /** Replaces the default reload once the new version takes over. */
    onNeedReload?: () => void;
    onRegisteredSW?: (url: string, registration: ServiceWorkerRegistration | undefined) => void;
  }): {
    needRefresh: [boolean, (value: boolean) => void];
    updateServiceWorker: () => Promise<void>;
  };
}

/** Chromium only; not in TypeScript's DOM types. */
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<unknown> };

/** Set by the inline script of BaseLayout, as the event may come before the app has loaded. */
declare var corbusInstallPrompt: BeforeInstallPromptEvent | null | undefined; // eslint-disable-line no-var -- only `var` declares a property of window
