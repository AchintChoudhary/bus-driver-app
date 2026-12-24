const getApiBaseUrl = () => {
  const url = process.env.EXPO_PUBLIC_API_URL;
  if (!url) {
    throw new Error('EXPO_PUBLIC_API_URL is not configured in .env');
  }
  return url.replace(/\/+$/, '');
};

/**
 * Perform an HTTP JSON request against bus-api and normalize API_CONTRACT error responses.
 */
async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const baseUrl = getApiBaseUrl();
  const headers = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.code = data?.error?.code || 'HTTP_ERROR';
    throw err;
  }

  return data;
}

export function loginDriver({ schoolSlug, identifier, password }) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { schoolSlug, identifier, password },
  });
}

export function getMe(token) {
  return apiRequest('/api/me', { token });
}

export function getBuses(token) {
  return apiRequest('/api/buses', { token });
}

export function getRoutes(token) {
  return apiRequest('/api/routes', { token });
}

export function getActiveTrips(token) {
  return apiRequest('/api/trips/active', { token });
}

export function startTrip(token, { routeId, busId }) {
  return apiRequest('/api/trips/start', {
    method: 'POST',
    token,
    body: { routeId, busId },
  });
}

export function endTrip(token, tripId) {
  return apiRequest(`/api/trips/${tripId}/end`, {
    method: 'POST',
    token,
  });
}
