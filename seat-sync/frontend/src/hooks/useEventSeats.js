import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

export function useEventSeats(eventId, sessionId, pollIntervalMs = 2500) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const inFlightRef = useRef(false);
  const hasLoadedRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchSeats = useCallback(
    async ({ silent = false } = {}) => {
      if (!eventId || inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent && !hasLoadedRef.current) {
        setLoading(true);
      }

      try {
        const result = await api.getEventSeats(eventId, sessionId);
        if (!mountedRef.current) return;
        hasLoadedRef.current = true;
        setData(result);
        setError(null);
        setLastSyncedAt(new Date());
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err.message || 'Failed to load seat availability.');
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [eventId, sessionId]
  );

  useEffect(() => {
    mountedRef.current = true;
    inFlightRef.current = false;
    hasLoadedRef.current = false;
    fetchSeats({ silent: false });

    const interval = setInterval(() => {
      fetchSeats({ silent: true });
    }, pollIntervalMs);

    return () => {
      mountedRef.current = false;
      clearInterval(interval);
    };
  }, [fetchSeats, pollIntervalMs]);

  return {
    event: data?.event ?? null,
    seats: data?.seats ?? [],
    serverTimeUtc: data?.serverTimeUtc ?? null,
    loading,
    error,
    lastSyncedAt,
    refreshNow: () => fetchSeats({ silent: true }),
  };
}
