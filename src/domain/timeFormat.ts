// Times shown to riders, always in Córdoba's time zone whatever the device's.
export const TIME_ZONE = 'Europe/Madrid';

const timeFormat = new Intl.DateTimeFormat('es-ES', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "13:06". */
export function formatTime(epochSeconds: number): string {
  return timeFormat.format(epochSeconds * 1000);
}

/** Clock time of a service-day time, which runs past 24:00 for late trips: 87300 → "00:15". */
export function formatServiceTime(serviceSeconds: number): string {
  const minutes = Math.floor(serviceSeconds / 60);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
}

/** "A su hora", "3 min de retraso", "2 min adelantado". */
export function formatDelay(delaySeconds: number): string {
  const minutes = Math.round(Math.abs(delaySeconds) / 60);
  if (minutes === 0 || Math.abs(delaySeconds) < 90) return 'A su hora';
  return delaySeconds > 0
    ? `${String(minutes)} min de retraso`
    : `${String(minutes)} min adelantado`;
}

/** Whole minutes, at least 1: "7 min". */
export function formatMinutes(seconds: number): string {
  return `${String(Math.max(1, Math.round(seconds / 60)))} min`;
}
