// CorBus as an installed app: new versions, the option to install it and its offline data.
import { Download, Share } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

import { Button } from '@/components/ui/button';

import { loadDays, loadNetwork } from './data';
import { useMediaQuery } from './hooks';
import { Callout } from './notices';

/** Fired by the inline script of BaseLayout when corbusInstallPrompt changes. */
const INSTALL_PROMPT_EVENT = 'corbus:installprompt';

type AppUpdate = { available: boolean; apply: () => void };

/** Registers the service worker and says when a new version waits for the rider to apply it. */
export function useAppUpdate(): AppUpdate {
  const requestedRef = useRef(false);
  /** Another tab applied the update: this one only has to reload. */
  const replacedRef = useRef(false);
  const {
    needRefresh: [available],
    updateServiceWorker,
  } = useRegisterSW({
    // After the load event, so the precache does not compete with the first arrivals.
    immediate: false,
    // The default reloads every open tab; the controllerchange below only the one that asked.
    onNeedReload: () => undefined,
    onRegisteredSW: (_url, registration) => {
      // An installed app can stay open for days without the navigation that looks for updates.
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) registration?.update().catch(() => undefined);
      });
    },
  });

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const { serviceWorker } = navigator;
    let firstInstall = serviceWorker.controller === null;
    const onControllerChange = (): void => {
      if (firstInstall) {
        firstInstall = false;
        void keepDataOffline();
      } else if (requestedRef.current) window.location.reload();
      else replacedRef.current = true;
    };
    serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => {
      serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  return {
    available,
    apply: () => {
      if (replacedRef.current) {
        window.location.reload();
        return;
      }
      requestedRef.current = true;
      void updateServiceWorker();
    },
  };
}

/** The first visit downloads its data before the service worker can see it: ask again to keep it. */
async function keepDataOffline(): Promise<void> {
  try {
    await loadDays(await loadNetwork(), Date.now() / 1000);
  } catch {
    // Only a copy for later: the next visit tries again.
  }
}

export function UpdateNotice({ available, apply }: AppUpdate) {
  return (
    <div role="status">
      {available && (
        <Callout className="mx-5 mb-2 flex items-center gap-3">
          <p className="min-w-0 flex-1 font-semibold">Hay una versión nueva</p>
          <Button variant="secondary" className="bg-card" onClick={apply}>
            Actualizar
          </Button>
        </Callout>
      )}
    </div>
  );
}

/** How to install CorBus, where the browser allows it; nothing once installed. */
export function InstallOption() {
  const standalone = useMediaQuery('(display-mode: standalone)');
  const prompt = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(INSTALL_PROMPT_EVENT, onChange);
      return () => {
        window.removeEventListener(INSTALL_PROMPT_EVENT, onChange);
      };
    },
    () => window.corbusInstallPrompt ?? null,
    () => null,
  );
  // Only WebKit has `standalone`, and only iPhone and iPad among its devices have a touch screen.
  const ios = 'standalone' in navigator && navigator.maxTouchPoints > 0;
  const installed = standalone || ('standalone' in navigator && navigator.standalone === true);
  if (installed || (!prompt && !ios)) return null;
  return (
    <section
      aria-labelledby="instalar"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-center gap-3">
        <img src="/favicon.svg" alt="" width={48} height={48} className="size-12 shrink-0" />
        <div className="min-w-0">
          <h2 id="instalar" className="text-base leading-snug font-bold">
            ¿Cuánto le queda al autobús?
          </h2>
          <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
            Con CorBus a mano, se sabe con un toque.
          </p>
        </div>
      </div>
      {prompt ? (
        <Button variant="secondary" className="w-full" onClick={() => void prompt.prompt()}>
          <Download aria-hidden="true" className="size-5" />
          Instalar CorBus
        </Button>
      ) : (
        <p className="flex items-center gap-2 text-sm">
          <Share aria-hidden="true" className="size-5 shrink-0" />
          <span>
            <b>Compartir</b> &gt; <b>Añadir a pantalla de inicio</b>
          </span>
        </p>
      )}
    </section>
  );
}
