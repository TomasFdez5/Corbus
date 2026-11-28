// Downloads the static network and the schedules of the service days the app needs now.
import type { LoadedDay } from '@/domain/fleet';
import {
  decodeDay,
  decodeNetwork,
  type DayData,
  type Network,
  type NetworkData,
} from '@/domain/network';
import { addDays, localGtfsDate, serviceDayStart } from '@/domain/serviceTime';
import { TIME_ZONE } from '@/domain/timeFormat';

// Own build-time files with a typed contract; not validated here to keep Zod out of the bundle.
async function fetchJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  return (await response.json()) as T;
}

export async function loadNetwork(): Promise<Network> {
  const data = await fetchJson<NetworkData>('/datos/red.json');
  if (!data) throw new Error('Network data not found');
  return decodeNetwork(data);
}

/**
 * Today's and yesterday's schedules (yesterday's late trips run past midnight).
 */
export async function loadDays(network: Network, now: number): Promise<LoadedDay[]> {
  const today = localGtfsDate(now, TIME_ZONE);
  // Days outside the published calendar have no file: skip them instead of asking for a 404.
  const dates = [today, addDays(today, -1)].filter(
    (date) => date >= network.serviceStart && date <= network.serviceEnd,
  );
  const days = await Promise.all(dates.map((date) => loadDay(network, date)));
  return days.filter((day): day is LoadedDay => day !== null);
}

/**
 * Tomorrow's schedule, kept apart from the days that drive the map and the planner: it only
 * answers "when is the next bus" once today's service is over.
 */
export async function loadNextDay(network: Network, now: number): Promise<LoadedDay | null> {
  const date = addDays(localGtfsDate(now, TIME_ZONE), 1);
  if (date < network.serviceStart || date > network.serviceEnd) return null;
  return loadDay(network, date);
}

async function loadDay(network: Network, date: string): Promise<LoadedDay | null> {
  const data = await fetchJson<DayData>(`/datos/dia/${date}.json`);
  return (
    data && {
      date,
      start: serviceDayStart(date, TIME_ZONE),
      schedule: decodeDay(data, network),
    }
  );
}
