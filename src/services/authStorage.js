import * as SecureStore from 'expo-secure-store';

const KEYS = {
  TOKEN: 'bus_driver_jwt',
  USER: 'bus_driver_user',
  ACTIVE_TRIP: 'bus_driver_active_trip',
};

/**
 * Persist JWT token in encrypted device storage.
 */
export async function saveToken(token) {
  await SecureStore.setItemAsync(KEYS.TOKEN, token);
}

/**
 * Retrieve stored JWT token, or null if absent.
 */
export async function getToken() {
  return SecureStore.getItemAsync(KEYS.TOKEN);
}

/**
 * Persist authenticated driver user object.
 */
export async function saveUser(user) {
  await SecureStore.setItemAsync(KEYS.USER, JSON.stringify(user));
}

/**
 * Retrieve stored user object, or null if absent/invalid.
 */
export async function getUser() {
  const raw = await SecureStore.getItemAsync(KEYS.USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Persist the currently active trip so background location tasks can read tripId.
 */
export async function saveActiveTrip(trip) {
  if (!trip) {
    await SecureStore.deleteItemAsync(KEYS.ACTIVE_TRIP);
    return;
  }
  await SecureStore.setItemAsync(KEYS.ACTIVE_TRIP, JSON.stringify(trip));
}

/**
 * Retrieve the currently active trip, or null if none.
 */
export async function getActiveTrip() {
  const raw = await SecureStore.getItemAsync(KEYS.ACTIVE_TRIP);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Clear all stored session and trip state on sign out.
 */
export async function clearSession() {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.TOKEN),
    SecureStore.deleteItemAsync(KEYS.USER),
    SecureStore.deleteItemAsync(KEYS.ACTIVE_TRIP),
  ]);
}
