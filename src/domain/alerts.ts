/** Domain view of a GTFS-RT alert (in Aucorsa's feed, always a detour). */
export type Alert = {
  title: string;
  text: string;
  url: string | null;
  /** Affected stop and route ids from informed_entity. */
  stopIds: string[];
  routeIds: string[];
};

export type AlertSummary = { title: string; text: string; url: string | null };

/**
 * Alerts affecting a stop: those naming it, plus route-wide ones (no stops) for lines that serve it.
 * @param {readonly string[]} routeIds - Routes serving the stop.
 * @returns {AlertSummary[]} Deduplicated and sorted by title.
 */
export function getStopAlerts(
  alerts: readonly Alert[],
  stopId: string,
  routeIds: readonly string[],
): AlertSummary[] {
  return summarize(
    alerts.filter(
      (alert) =>
        alert.stopIds.includes(stopId) ||
        (alert.stopIds.length === 0 && alert.routeIds.some((id) => routeIds.includes(id))),
    ),
  );
}

/** An alert with every line it affects. */
export type LineAlert = AlertSummary & { routeIds: string[] };

/**
 * Every alert naming some route, once, with the routes of all its copies merged: the feed lists
 * one detour once per stop and repeats alerts.
 * @returns {LineAlert[]} Sorted by title.
 */
export function getLineAlerts(alerts: readonly Alert[]): LineAlert[] {
  const routeIdsByKey = new Map<string, Set<string>>();
  for (const alert of alerts) {
    const ids = routeIdsByKey.get(alertKey(alert)) ?? new Set<string>();
    for (const id of alert.routeIds) ids.add(id);
    routeIdsByKey.set(alertKey(alert), ids);
  }
  return summarize(alerts.filter((alert) => alert.routeIds.length > 0)).map((summary) => ({
    ...summary,
    routeIds: [...(routeIdsByKey.get(alertKey(summary)) ?? [])].sort(),
  }));
}

// The feed repeats alerts (and one detour is listed once per stop), so they are deduplicated by
// their normalized texts.
function summarize(alerts: readonly Alert[]): AlertSummary[] {
  const byKey = new Map<string, AlertSummary>();
  for (const alert of alerts) {
    const key = alertKey(alert);
    if (!byKey.has(key)) byKey.set(key, { title: alert.title, text: alert.text, url: alert.url });
  }
  return [...byKey.values()].sort((a, b) => a.title.localeCompare(b.title, 'es'));
}

function alertKey(alert: AlertSummary): string {
  return [alert.title, alert.text, alert.url ?? ''].map(normalize).join('\n');
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** A line alert that touches the rider, with the first saved stop it touches. */
export type RiderAlert = LineAlert & { stopName: string };

/**
 * Line alerts on a line of a saved stop.
 * @param {readonly { name: string; routeIds: readonly string[] }[]} stops - Saved stops and their routes.
 * @returns {RiderAlert[]} In the order of `alerts`.
 */
export function riderAlerts(
  alerts: readonly LineAlert[],
  stops: readonly { name: string; routeIds: readonly string[] }[],
): RiderAlert[] {
  return alerts.flatMap((alert) => {
    const stop = stops.find((saved) => saved.routeIds.some((id) => alert.routeIds.includes(id)));
    return stop ? [{ ...alert, stopName: stop.name }] : [];
  });
}
