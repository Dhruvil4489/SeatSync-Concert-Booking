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
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function formatEventTime(isoString) {
  if (!isoString) return '7:30 PM IST';
  const date = new Date(isoString);
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
  return `${time.toUpperCase()} IST`;
}

export function formatDateTimeIST(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return (
    new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(date) + ' IST'
  );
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

export async function downloadTicketPdfBlob(bookingId, sessionId) {
  const activeSession = sessionId || getOrCreateSessionId();
  const response = await fetch(`${API_BASE}/api/bookings/${encodeURIComponent(bookingId)}/ticket`, {
    method: 'GET',
    headers: {
      'X-Session-Id': activeSession,
    },
  });

  if (!response.ok) {
    let errBody = null;
    try {
      errBody = await response.json();
    } catch {
      errBody = null;
    }
    throw new ApiError(
      errBody?.error || `Failed to download PDF ticket (${response.status})`,
      response.status,
      errBody?.code || 'PDF_DOWNLOAD_FAILED'
    );
  }

  return response.blob();
}

export const api = {
  getHealth: (sessionId) => request('/api/health', { sessionId }),
  getEvents: (sessionId, signal) => request('/api/events', { sessionId, signal }),
  getEventSeats: (eventId, sessionId, signal) =>
    request(`/api/events/${encodeURIComponent(eventId)}/seats`, { sessionId, signal }),
  createReservation: (eventId, seatIds, sessionId) =>
    request('/api/reservations', {
      method: 'POST',
      body: { eventId, seatIds },
      sessionId,
    }),
  updateReservationCustomer: (reservationId, customer, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}/customer`, {
      method: 'PUT',
      body: customer,
      sessionId,
    }),
  getReservation: (reservationId, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}`, { sessionId }),
  cancelReservation: (reservationId, sessionId) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}`, {
      method: 'DELETE',
      sessionId,
    }),
  payReservation: (
    reservationId,
    { idempotencyKey, paymentMethod, simulateFailure, customer },
    sessionId
  ) =>
    request(`/api/reservations/${encodeURIComponent(reservationId)}/pay`, {
      method: 'POST',
      body: { idempotencyKey, paymentMethod, simulateFailure, customer },
      sessionId,
    }),
  getBookings: (sessionId) => request('/api/bookings', { sessionId }),
  getSystemStatus: (sessionId) => request('/api/system/status', { sessionId }),
};
