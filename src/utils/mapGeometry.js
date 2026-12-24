/**
 * Safely extract a string ID from either a raw ID string or a populated Mongo/API object.
 */
export function getRefId(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    return value.id || value._id || null;
  }
  return null;
}

/**
 * Convert a GeoJSON [lng, lat] coordinate pair into a Leaflet-friendly [lat, lng] pair.
 * Returns null if the input is missing or not finite coordinates.
 */
export function geoJsonToLatLng(coord) {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lng = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return [lat, lng];
}

/**
 * Safely normalize route.stops (whether stopId is populated or not) into ordered stop objects.
 */
export function extractOrderedStops(route) {
  const rawStops = Array.isArray(route?.stops) ? route.stops : [];

  const normalized = rawStops.map((entry, index) => {
    const populated =
      entry?.stopId && typeof entry.stopId === 'object' ? entry.stopId : null;
    const stopObj = populated || entry || {};

    const orderNum = Number(entry?.stopOrder);
    const stopOrder = Number.isFinite(orderNum) && orderNum > 0 ? orderNum : index + 1;

    const id = getRefId(entry?.stopId) || getRefId(entry) || `stop-${stopOrder}-${index}`;
    const name =
      typeof stopObj?.name === 'string' && stopObj.name.trim()
        ? stopObj.name.trim()
        : `Stop ${stopOrder}`;
    const landmark =
      typeof stopObj?.landmark === 'string' ? stopObj.landmark.trim() : '';
    const plannedTime =
      typeof entry?.plannedTime === 'string'
        ? entry.plannedTime.trim()
        : typeof stopObj?.plannedTime === 'string'
          ? stopObj.plannedTime.trim()
          : '';

    const latLng = geoJsonToLatLng(stopObj?.location?.coordinates);

    return {
      id: String(id),
      stopOrder,
      name,
      landmark,
      plannedTime,
      latLng,
    };
  });

  return normalized.sort((a, b) => a.stopOrder - b.stopOrder);
}

/**
 * Extract route polyline segments in [lat, lng] format.
 * Supports GeoJSON LineString and MultiLineString, with a dashed fallback connecting ordered stops.
 */
export function extractRoutePolylines(route, orderedStops = []) {
  const rawGeo =
    route?.routeGeometry?.type === 'Feature'
      ? route.routeGeometry.geometry
      : route?.routeGeometry;

  if (rawGeo && typeof rawGeo === 'object') {
    if (rawGeo.type === 'LineString' && Array.isArray(rawGeo.coordinates)) {
      const points = rawGeo.coordinates.map(geoJsonToLatLng).filter(Boolean);
      if (points.length >= 2) {
        return { polylines: [points], isDashedFallback: false };
      }
    }

    if (rawGeo.type === 'MultiLineString' && Array.isArray(rawGeo.coordinates)) {
      const segments = rawGeo.coordinates
        .map((line) =>
          Array.isArray(line) ? line.map(geoJsonToLatLng).filter(Boolean) : []
        )
        .filter((seg) => seg.length >= 2);
      if (segments.length > 0) {
        return { polylines: segments, isDashedFallback: false };
      }
    }
  }

  const fallbackPoints = orderedStops.map((s) => s.latLng).filter(Boolean);
  if (fallbackPoints.length >= 2) {
    return { polylines: [fallbackPoints], isDashedFallback: true };
  }

  return { polylines: [], isDashedFallback: true };
}

/**
 * Compute approximate Haversine distance in meters between two [lat, lng] points.
 */
function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Pick the upcoming stop for the next-stop card based on driver's latest [lat, lng].
 */
export function getNextStop(orderedStops, driverCoords) {
  if (!Array.isArray(orderedStops) || orderedStops.length === 0) return null;
  if (!Array.isArray(driverCoords) || driverCoords.length < 2) {
    return orderedStops[0];
  }

  let nearestIdx = 0;
  let nearestDist = Infinity;

  orderedStops.forEach((stop, idx) => {
    if (!stop.latLng) return;
    const d = distanceMeters(driverCoords, stop.latLng);
    if (d < nearestDist) {
      nearestDist = d;
      nearestIdx = idx;
    }
  });

  if (nearestDist < 80 && nearestIdx + 1 < orderedStops.length) {
    return orderedStops[nearestIdx + 1];
  }
  return orderedStops[nearestIdx];
}
