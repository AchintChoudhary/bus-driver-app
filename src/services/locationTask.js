import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { getActiveTrip, getToken } from './authStorage';
import { connectSocket, emitTripLocation } from './socketService';

export const LOCATION_TASK_NAME = 'BUS_DRIVER_BACKGROUND_LOCATION';

let telemetry = {
  pingCount: 0,
  lastCoords: null, // [lat, lng] for UI display
  lastSpeedKmh: 0,
  lastSentAt: null,
  lastError: null,
};

const telemetryListeners = new Set();

function notifyTelemetry() {
  const snapshot = { ...telemetry };
  telemetryListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore UI listener errors
    }
  });
}

export function resetTelemetry() {
  telemetry = {
    pingCount: 0,
    lastCoords: null,
    lastSpeedKmh: 0,
    lastSentAt: null,
    lastError: null,
  };
  notifyTelemetry();
}

export function subscribeTelemetry(listener) {
  telemetryListeners.add(listener);
  listener({ ...telemetry });
  return () => {
    telemetryListeners.delete(listener);
  };
}

/**
 * Convert Expo LocationObject into the exact API_CONTRACT.md `trip:location:send` payload.
 */
function formatLocationPayload(tripId, location) {
  const { coords, timestamp } = location;
  const speedMs = typeof coords.speed === 'number' && coords.speed >= 0 ? coords.speed : 0;
  const speedKmh = Number((speedMs * 3.6).toFixed(2));
  const headingDeg =
    typeof coords.heading === 'number' && coords.heading >= 0
      ? Math.round(coords.heading)
      : 0;

  return {
    tripId,
    lng: coords.longitude,
    lat: coords.latitude,
    speedKmh,
    headingDeg,
    recordedAt: new Date(timestamp || Date.now()).toISOString(),
  };
}

// Must be defined at module top-level for expo-task-manager background execution.
TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
  if (error) {
    telemetry = { ...telemetry, lastError: error.message || 'Location task error' };
    notifyTelemetry();
    return;
  }

  const locations = data?.locations;
  if (!Array.isArray(locations) || locations.length === 0) {
    return;
  }

  try {
    const [activeTrip, token] = await Promise.all([getActiveTrip(), getToken()]);
    if (!activeTrip?.id || !token) {
      return;
    }

    const latestLocation = locations[locations.length - 1];
    const payload = formatLocationPayload(activeTrip.id, latestLocation);

    connectSocket(token);
    const sentImmediately = emitTripLocation(payload);

    telemetry = {
      pingCount: telemetry.pingCount + 1,
      lastCoords: [payload.lat, payload.lng],
      lastSpeedKmh: payload.speedKmh,
      lastSentAt: payload.recordedAt,
      lastError: sentImmediately ? null : 'Network offline — queued for reconnect',
    };
    notifyTelemetry();
  } catch (err) {
    telemetry = {
      ...telemetry,
      lastError: err?.message || 'Failed to process GPS update',
    };
    notifyTelemetry();
  }
});

/**
 * Request foreground + background location permissions and start Android foreground service tracking.
 */
export async function startBackgroundTracking() {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    throw new Error('Foreground location permission is required to start a trip.');
  }

  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') {
    throw new Error(
      'Background location permission ("Allow all the time") is required so GPS continues when the screen is locked.'
    );
  }

  const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (alreadyRunning) {
    return;
  }

  await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 4000,
    distanceInterval: 10,
    deferredUpdatesInterval: 4000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Trip Active - Sharing bus location',
      notificationBody: 'Live GPS tracking is running in the background.',
      notificationColor: '#1D4ED8',
    },
  });
}

/**
 * Stop background GPS updates if currently active.
 */
export async function stopBackgroundTracking() {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
    if (running) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
    }
  } catch {
    // Ignore stop errors if task was not registered
  }
}
