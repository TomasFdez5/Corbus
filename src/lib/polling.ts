/**
 * Calls `load` now and every `intervalMs` while the tab is visible; returns a stop function.
 * Each call aborts the previous one; a hidden tab pauses polling and showing it again refreshes.
 */
export function startPolling(
  load: (signal: AbortSignal) => Promise<void>,
  intervalMs: number,
): () => void {
  let controller: AbortController | undefined;
  let timer: number | undefined;

  const run = (): void => {
    controller?.abort();
    controller = new AbortController();
    void load(controller.signal);
  };
  const start = (): void => {
    run();
    timer = window.setInterval(run, intervalMs);
  };
  const pause = (): void => {
    window.clearInterval(timer);
    controller?.abort();
  };
  const onVisibilityChange = (): void => {
    pause();
    if (!document.hidden) start();
  };

  if (!document.hidden) start();
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    pause();
  };
}
