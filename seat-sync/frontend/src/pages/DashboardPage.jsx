import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  MapPin,
  Sparkles,
  Ticket,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  Music,
  Clock,
  ShieldCheck,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { api, ApiError, formatEventDate, formatEventTime, formatINR } from '../services/api';
import { useEventSeats } from '../hooks/useEventSeats';
import { SeatLegend } from '../components/SeatLegend';
import { SeatMap } from '../components/SeatMap';
import { BookingSummary } from '../components/BookingSummary';

const MAX_SEATS = 6;
const CATEGORY_FILTERS = ['ALL', 'VIP', 'Premium', 'Standard'];

const HIGHLIGHTS = [
  {
    icon: Music,
    title: '360° Synth & Orchestral Live Set',
    text: 'Featuring Aether Pulse, Kairo & The Neon Ensemble, and DJ Zara Voss on a custom spatial audio rig.',
  },
  {
    icon: ShieldCheck,
    title: 'Atomic Zero-Double-Booking',
    text: 'Every hold is verified inside serialized database transactions so no seat can ever be sold twice.',
  },
  {
    icon: Ticket,
    title: 'Instant PDF & WhatsApp Pass',
    text: 'Receive a scannable QR digital admission pass, downloadable PDF tickets, and one-tap WhatsApp sharing.',
  },
];

const FAQS = [
  {
    q: 'How long are my selected seats held during checkout?',
    a: 'Once you click Reserve Seats, the server atomically locks your seats for 120 seconds while you enter attendee details and complete simulated payment.',
  },
  {
    q: 'What happens if two users click Reserve on the same seat at once?',
    a: 'SQLite BEGIN IMMEDIATE transactions ensure only the first request succeeds. The second user receives an immediate conflict alert and live availability refreshes automatically.',
  },
  {
    q: 'Are real payments or banking details collected?',
    a: 'No. All payment options (Simulated UPI, Demo Card, Demo Wallet) are strictly demonstration flows that never ask for real PINs, CVVs, or card numbers.',
  },
];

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
  const [activeCategory, setActiveCategory] = useState('ALL');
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
        `Seat(s) ${removedNumbers.join(', ')} were just reserved by another customer. Please select another available seat.`
      );
    }
  }, [seats]);

  useEffect(() => {
    setSelectedIds([]);
    setConflictError(null);
  }, [sessionId]);

  const selectedSeats = useMemo(() => {
    const seatById = new Map(seats.map((s) => [s.id, s]));
    return selectedIds.map((id) => seatById.get(id)).filter(Boolean);
  }, [seats, selectedIds]);

  const seatStats = useMemo(() => {
    let available = 0;
    let held = 0;
    let sold = 0;
    for (const seat of seats) {
      if (seat.status === 'AVAILABLE') available++;
      else if (seat.status === 'HELD') held++;
      else if (seat.status === 'SOLD') sold++;
    }
    return { available, held, sold, selected: selectedSeats.length };
  }, [seats, selectedSeats.length]);

  const handleToggleSeat = (seat) => {
    if (seat.status !== 'AVAILABLE') return;
    setConflictError(null);

    setSelectedIds((prev) => {
      if (prev.includes(seat.id)) {
        return prev.filter((id) => id !== seat.id);
      }
      if (prev.length >= MAX_SEATS) {
        setConflictError(`You can reserve a maximum of ${MAX_SEATS} seats per booking.`);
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

  const totalSelectedPaise = selectedSeats.reduce((sum, s) => sum + s.priceInPaise, 0);

  return (
    <div className="space-y-12 pb-16 sm:pb-4">
      {/* Premium Concert Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-midnight-800 via-midnight-900 to-purple-950/70 p-6 sm:p-10 shadow-2xl">
        <div className="pointer-events-none absolute -right-16 -top-16 h-72 w-72 rounded-full bg-purple-600/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-purple-400/40 bg-purple-500/15 px-3.5 py-1 text-xs font-bold text-purple-200">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Live Music Experience</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Booking Open Now</span>
              </span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl leading-tight">
              {event?.name || 'Neon Nights Music Festival'}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {event?.description ||
                'An electrifying night of synthwave, electronic headliners, and live orchestral visuals under the dome.'}
            </p>

            <div className="rounded-2xl border border-white/10 bg-midnight-950/55 px-4 py-3 text-xs sm:text-sm text-slate-200">
              <span className="text-purple-300 font-semibold">Featuring: </span>
              <span>{event?.artists || 'Aether Pulse • Kairo & The Neon Ensemble • DJ Zara Voss'}</span>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-2.5 pt-1 text-sm text-slate-200">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-purple-400" />
                <span>
                  {event ? `${formatEventDate(event.eventDate)} • ${formatEventTime(event.eventDate)}` : 'Sat, 26 Dec 2026 • 7:30 PM IST'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-cyan-400" />
                <span>Gates Open: {event?.gatesOpenTime || '6:00 PM IST'}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-indigo-400" />
                <span>{event?.venue || 'Starlight Dome Arena, Bengaluru'}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-white/15 bg-midnight-950/80 p-5 backdrop-blur-md sm:min-w-[290px] shadow-xl">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <span className="block text-xs text-slate-400">Starting from</span>
                <span className="font-mono text-3xl font-extrabold text-white">
                  {event ? formatINR(event.startingPriceInPaise) : '₹799'}
                </span>
              </div>
              <div className="text-right">
                <span className="block text-xs text-slate-400">Live Availability</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-lg font-bold text-emerald-300">
                  <Ticket className="h-4 w-4" />
                  {event ? `${event.availableSeats} / ${event.totalSeats}` : '—'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={scrollToSeats}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-purple-600/30 hover:from-purple-500 hover:to-indigo-500 transition"
            >
              <span>Book Your Seats</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Active Hold Resume Banner */}
      {activeReservation && activeReservation.status === 'ACTIVE' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-500/10 px-5 py-3.5 text-sm">
          <div className="text-amber-100">
            <span className="font-bold">Active Seat Hold:</span>{' '}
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 transition"
          >
            <span>Resume Checkout</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Seat Selection */}
      <section ref={seatSectionRef} className="space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-white">Interactive Seat Map</h2>
            <p className="text-xs text-slate-400">
              Live inventory syncs every 2.5 seconds.
              {lastSyncedAt && ` Last synced at ${lastSyncedAt.toLocaleTimeString()}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-midnight-900 p-1">
              {CATEGORY_FILTERS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    activeCategory === cat
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat === 'ALL' ? 'All Tiers' : cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={refreshNow}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-midnight-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-midnight-800 hover:text-white transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Live Seat Counts Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-500/25 bg-midnight-900/75 px-3.5 py-2.5">
            <span className="block text-[11px] text-slate-400">Available</span>
            <span className="font-mono text-lg font-bold text-emerald-300">
              {seatStats.available}
            </span>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-midnight-900/75 px-3.5 py-2.5">
            <span className="block text-[11px] text-slate-400">Currently Held</span>
            <span className="font-mono text-lg font-bold text-amber-300">{seatStats.held}</span>
          </div>
          <div className="rounded-xl border border-rose-500/25 bg-midnight-900/75 px-3.5 py-2.5">
            <span className="block text-[11px] text-slate-400">Sold</span>
            <span className="font-mono text-lg font-bold text-rose-300">{seatStats.sold}</span>
          </div>
          <div className="rounded-xl border border-purple-500/35 bg-midnight-900/75 px-3.5 py-2.5">
            <span className="block text-[11px] text-slate-400">Selected by You</span>
            <span className="font-mono text-lg font-bold text-purple-300">
              {seatStats.selected}
            </span>
          </div>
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
                activeCategory={activeCategory}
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

      {/* Event Highlights & Venue Info */}
      <section className="grid gap-5 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-white/10 bg-midnight-900/75 p-5 space-y-2.5"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 text-purple-300">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-white">{item.title}</h3>
              <p className="text-xs leading-relaxed text-slate-400">{item.text}</p>
            </div>
          );
        })}
      </section>

      {/* Ticket Tiers & Important Instructions + FAQ */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-midnight-900/75 p-6 space-y-4">
          <h3 className="text-lg font-bold text-white">Ticket Categories &amp; Venue Guide</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-purple-500/25 bg-purple-500/10 px-4 py-3">
              <div>
                <span className="font-bold text-purple-200">VIP (Rows A–B)</span>
                <p className="text-slate-400">Closest stage deck view + priority gate access</p>
              </div>
              <span className="font-mono text-sm font-bold text-white">₹2,499</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-4 py-3">
              <div>
                <span className="font-bold text-indigo-200">Premium (Rows C–E)</span>
                <p className="text-slate-400">Elevated center-arena acoustics and sightlines</p>
              </div>
              <span className="font-mono text-sm font-bold text-white">₹1,499</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-4 py-3">
              <div>
                <span className="font-bold text-cyan-200">Standard (Rows F–H)</span>
                <p className="text-slate-400">Full-view arena bowl seating</p>
              </div>
              <span className="font-mono text-sm font-bold text-white">₹799</span>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            <strong className="text-slate-200">Venue:</strong> Starlight Dome Arena, Bengaluru •
            Gates open 6:00 PM IST • Demo capacity: 80 seats across 8 rows.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-midnight-900/75 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-purple-400" />
            <h3 className="text-lg font-bold text-white">Frequently Asked Questions</h3>
          </div>
          <div className="space-y-3">
            {FAQS.map((faq) => (
              <div
                key={faq.q}
                className="rounded-xl border border-white/10 bg-midnight-950/60 p-3.5"
              >
                <h4 className="text-xs font-bold text-white">{faq.q}</h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mobile Sticky Bottom Reservation Bar */}
      {selectedSeats.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-purple-500/30 bg-midnight-950/95 px-4 py-3 backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <div>
              <span className="block text-xs text-slate-400">
                {selectedSeats.length} seat{selectedSeats.length === 1 ? '' : 's'} selected
              </span>
              <span className="font-mono text-base font-extrabold text-emerald-300">
                {formatINR(totalSelectedPaise)}
              </span>
            </div>
            <button
              type="button"
              disabled={reserving}
              onClick={handleReserve}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{reserving ? 'Locking…' : 'Reserve Seats'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
