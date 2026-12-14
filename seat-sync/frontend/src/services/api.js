const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const SESSION_STORAGE_KEY = 'seatsync_session_id';

function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess-${crypto.randomUUID()}`;
  }
  return `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateSessionId() {
  let id = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!id || id.length < 8) {
    id = generateSessionId();
    localStorage.setItem(SESSION_STORAGE_KEY, id);
  }
  return id;
}

export function rotateDemoSessionId() {
  const id = generateSessionId();
  localStorage.setItem(SESSION_STORAGE_KEY, id);
  return id;
}

export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem-${crypto.randomUUID()}`;
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function formatINR(paise) {
  const rupees = Math.round((paise ?? 0) / 100);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees);
}

export function formatEventDate(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);
}

export class ApiError extends Error {
  constructor(message, status, code, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, sessionId, signal } = {}) {
  const activeSession = sessionId || getOrCreateSessionId();
  const headers = {
    'X-Session-Id': activeSession,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    throw new ApiError(
      data?.error || `Request failed with status ${response.status}`,
      response.status,
      data?.code || 'REQUEST_FAILED',
      data?.details || null
    );
  }

  return data;
}

export const api = {
  getEvents: (sessionId, signal) => request('/api/events', { sessionId, signal }),
  getEventSeats: (eventId, sessionId, signal) =>
    request(`/api/events/${encodeURIComponent(eventId)}/seats`, { sessionId, signal }),
  createReservation: (eventId, seatIds, sessionId) =>
    request('/api/reservations', {
      method: 'POST',
      body: { eventId, seatIds },
      sessionId,
    }),
  getReservation: (reservationId, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}`, { sessionId }),
  cancelReservation: (reservationId, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      sessionId,
    }),
  payReservation: (reservationId, { idempotencyKey, paymentMethod, simulateFailure }, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}/pay`, {
      method: 'POST',
      body: { idempotencyKey, paymentMethod, simulateFailure },
      sessionId,
    }),
  getBookings: (sessionId) => request('/api/bookings', { sessionId }),
  getSystemStatus: (sessionId) => request('/api/system/status', { sessionId }),
};
