export type Occupancy = 'many-seats' | 'few-seats' | 'standing';

/** Domain view of a GTFS-RT vehicle position. */
export type VehiclePosition = {
  /** Fleet number, e.g. "62"; null when missing. */
  vehicleId: string | null;
  plate: string | null;
  tripId: string;
  /** From the feed's trip; null when missing. */
  routeId: string | null;
  lat: number;
  lon: number;
  /** Epoch seconds of the GPS reading. */
  timestamp: number;
  /** Meters per second; null when missing. */
  speed: number | null;
  occupancy: Occupancy | null;
};

/** A bus as the map app receives it. */
export type LiveVehicle = {
  /** Fleet number, or the trip id when the feed has none: stable while the bus runs. */
  id: string;
  tripId: string;
  routeId: string;
  lat: number;
  lon: number;
  timestamp: number;
  speed: number | null;
  occupancy: Occupancy | null;
  plate: string | null;
};

/** GTFS-RT OccupancyStatus names mapped to the three levels shown to riders; others mean no data. */
export const OCCUPANCY_BY_STATUS: Readonly<Record<string, Occupancy>> = {
  EMPTY: 'many-seats',
  MANY_SEATS_AVAILABLE: 'many-seats',
  FEW_SEATS_AVAILABLE: 'few-seats',
  STANDING_ROOM_ONLY: 'standing',
  CRUSHED_STANDING_ROOM_ONLY: 'standing',
  FULL: 'standing',
};

export const MAX_POSITION_AGE_SECONDS = 120; // buses report every ~30 s

// 5 decimals of a degree are ~1 m, finer than GPS accuracy.
const COORDINATE_DECIMALS = 5;

/**
 * Vehicles with a route and a fresh reading; lat/lon rounded to 5 decimals.
 * @param {number} now - Epoch seconds.
 */
export function getLiveVehicles(vehicles: readonly VehiclePosition[], now: number): LiveVehicle[] {
  return vehicles.flatMap((vehicle) => {
    if (vehicle.routeId === null) return [];
    if (now - vehicle.timestamp > MAX_POSITION_AGE_SECONDS) return [];
    return [
      {
        id: vehicle.vehicleId ?? vehicle.tripId,
        tripId: vehicle.tripId,
        routeId: vehicle.routeId,
        lat: round(vehicle.lat),
        lon: round(vehicle.lon),
        timestamp: vehicle.timestamp,
        speed: vehicle.speed === null ? null : Math.round(vehicle.speed * 10) / 10,
        occupancy: vehicle.occupancy,
        plate: vehicle.plate,
      },
    ];
  });
}

function round(value: number): number {
  return Number(value.toFixed(COORDINATE_DECIMALS));
}
