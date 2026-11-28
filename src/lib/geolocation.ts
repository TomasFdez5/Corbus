// Low accuracy is enough at street scale and answers faster, with less battery.
// A position up to 30 s old is reused: the rider has barely moved.
const POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 30_000,
};

export type GeolocationError = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

export const GEOLOCATION_MESSAGES: Record<GeolocationError, string> = {
  denied: 'Sin permiso de ubicación. Se activa en los ajustes del navegador.',
  unavailable: 'No se ha podido obtener la ubicación. Se puede volver a intentar.',
  timeout: 'La ubicación está tardando demasiado. Se puede volver a intentar.',
  unsupported: 'Este navegador no permite obtener la ubicación.',
};

// GeolocationPositionError codes: 1 permission denied, 2 position unavailable, 3 timeout.
const ERRORS_BY_CODE: Record<number, GeolocationError> = {
  1: 'denied',
  2: 'unavailable',
  3: 'timeout',
};

/**
 * Current position of the device. Resolves with the error too, so it can be awaited alongside
 * other work without unhandled rejections. The position never leaves the browser.
 */
export function getPosition(): Promise<GeolocationPosition | GeolocationError> {
  if (!('geolocation' in navigator)) return Promise.resolve('unsupported');
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => {
        resolve(ERRORS_BY_CODE[error.code] ?? 'unavailable');
      },
      POSITION_OPTIONS,
    );
  });
}
