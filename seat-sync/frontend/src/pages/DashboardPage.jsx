import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, MapPin, Sparkles, Ticket, ArrowRight, RefreshCw, AlertCircle } from 'lucide-react';
import { api, ApiError, formatEventDate, formatINR } from '../services/api';
import { useEventSeats } from '../hooks/useEventSeats';
import { SeatLegend } from '../components/SeatLegend';
import { SeatMap } from '../components/SeatMap';
import { BookingSummary } from '../components/BookingSummary';

const MAX_SEATS = 6;

export function DashboardPage({
  eventId,
  sessionId,
  activeReservation,
  onReservationCreated,
  onResumeCheckout,
}) {
  const { event, seats, loading, error, lastSyncedAt, refreshNow } = useEventSeats(
    eventId,
    sessionId,
    2500
  );

  const [selectedIds, setSelectedIds] = useState([]);
  const [reserving, setReserving] = useState(false);
  const [conflictError, setConflictError] = useState(null);
  const seatSectionRef = useRef(null);

  // Prune locally selected seats if a live poll reveals another user held or sold them.
  useEffect(() => {
    if (!seats.length || !selectedIds.length) return;
    const seatById = new Map(seats.map((s) => [s.id, s]));
    const stillAvailable = [];
    const removedNumbers = [];

    for (const id of selectedIds) {
      const seat = seatById.get(id);
      if (seat && seat.status === 'AVAILABLE') {
        stillAvailable.push(id);
      } else if (seat) {
        removedNumbers.push(seat.seatNumber);
      }
    }

    if (removedNumbers.length > 0) {
      setSelectedIds(stillAvailable);
      setConflictError(
        `Seat(s) ${removedNumbers.join(', ')} became unavailable and were removed from your selection.`
      );
    }
  }, [seats]);

  // Clear local selection when switching demo sessions
  useEffect(() => {
    setSelectedIds([]);
    setConflictError(null);
  }, [sessionId]);

  const selectedSeats = useMemo(() => {
    const seatById = new Map(seats.map((s) => [s.id, s]));
    return selectedIds.map((id) => seatById.get(id)).filter(Boolean);
  }, [seats, selectedIds]);

  const handleToggleSeat = (seat) => {
    if (seat.status !== 'AVAILABLE') return;
    setConflictError(null);

    setSelectedIds((prev) => {
      if (prev.includes(seat.id)) {
        return prev.filter((id) => id !== seat.id);
      }
      if (prev.length >= MAX_SEATS) {
        setConflictError(`Maximum ${MAX_SEATS} seats can be reserved at once.`);
        return prev;
      }
      return [...prev, seat.id];
    });
  };

  const handleReserve = async () => {
    if (selectedIds.length === 0 || reserving) return;
    setReserving(true);
    setConflictError(null);

    try {
      const reservation = await api.createReservation(eventId, selectedIds, sessionId);
      setSelectedIds([]);
      await refreshNow();
      onReservationCreated(reservation);
    } catch (err) {
      await refreshNow();
      if (err instanceof ApiError && err.status === 409) {
        setConflictError(err.message);
      } else {
        setConflictError(err.message || 'Unable to reserve selected seats.');
      }
    } finally {
      setReserving(false);
    }
  };

  const scrollToSeats = () => {
    seatSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="space-y-8">
      {/* Concert Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-midnight-800 via-midnight-900 to-purple-950/60 p-6 sm:p-10 shadow-2xl">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-purple-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-indigo-600/15 blur-3xl" />

        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/30 bg-purple-500/15 px-3.5 py-1 text-xs font-semibold text-purple-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Featured Live Concert • Real-Time Atomic Booking</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              {event?.name || 'Neon Nights Music Festival'}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {event?.description ||
                'An electrifying night of synthwave, electronic headliners, and live orchestral visuals under the dome.'}
            </p>

            <div className="flex flex-wrap gap-x-6 gap-y-2.5 pt-1 text-sm text-slate-200">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-purple-400" />
                <span>{event ? formatEventDate(event.eventDate) : 'Sat, 26 Dec 2026'}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-indigo-400" />
                <span>{event?.venue || 'Starlight Dome Arena, Bengaluru'}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-midnight-950/70 p-5 backdrop-blur-sm sm:min-w-[280px]">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <span className="block text-xs text-slate-400">Tickets starting at</span>
                <span className="font-mono text-2xl font-bold text-white">
                  {event ? formatINR(event.startingPriceInPaise) : '₹799'}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-xs text-slate-400">Available</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-lg font-bold text-emerald-300">
                  <Ticket className="h-4 w-4" />
                  {event ? `${event.availableSeats} / ${event.totalSeats}` : '—'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={scrollToSeats}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-purple-600/25 hover:from-purple-500 hover:to-indigo-500 transition"
            >
              <span>Book Now</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Active Hold Resume Banner */}
      {activeReservation && activeReservation.status === 'ACTIVE' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-5 py-3.5 text-sm">
          <div className="text-amber-100">
            <span className="font-semibold">Active Seat Hold:</span>{' '}
            <span>
              You currently hold{' '}
              <strong className="font-mono">
                {activeReservation.seats.map((s) => s.seatNumber).join(', ')}
              </strong>{' '}
              ({formatINR(activeReservation.totalAmountInPaise)}).
            </span>
          </div>
          <button
            type="button"
            onClick={onResumeCheckout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition"
          >
            <span>Resume Checkout</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Seat Selection */}
      <section ref={seatSectionRef} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Select Your Seats</h2>
            <p className="text-xs text-slate-400">
              Live availability refreshes automatically every 2.5 seconds.
              {lastSyncedAt && ` Last synced ${lastSyncedAt.toLocaleTimeString()}.`}
            </p>
          </div>
          <button
            type="button"
            onClick={refreshNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-midnight-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-midnight-800 hover:text-white transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Sync Seats</span>
          </button>
        </div>

        <SeatLegend />

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {loading && seats.length === 0 ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="h-96 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70 lg:col-span-2" />
            <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70" />
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
            <div className="lg:col-span-2">
              <SeatMap
                seats={seats}
                selectedIds={selectedIds}
                onToggleSeat={handleToggleSeat}
                maxSeats={MAX_SEATS}
              />
            </div>

            <div>
              <BookingSummary
                selectedSeats={selectedSeats}
                maxSeats={MAX_SEATS}
                onRemoveSeat={(id) => setSelectedIds((prev) => prev.filter((x) => x !== id))}
                onClearSelection={() => setSelectedIds([])}
                onReserve={handleReserve}
                reserving={reserving}
                conflictError={conflictError}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
