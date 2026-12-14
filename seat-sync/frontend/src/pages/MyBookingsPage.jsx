import { useState } from 'react';
import { CalendarCheck, Ticket, RefreshCw, AlertCircle, Printer } from 'lucide-react';
import { formatEventDate, formatINR } from '../services/api';
import { PrintableTicket } from '../components/PrintableTicket';

export function MyBookingsPage({ bookings, loading, error, onRefresh, onBookSeats }) {
  const [selectedTicket, setSelectedTicket] = useState(null);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">My Bookings</h1>
          <p className="text-xs text-slate-400">
            Confirmed tickets persisted in SQLite for your current demo session.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-midnight-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-midnight-800 hover:text-white transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="no-print flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="h-5 w-5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {selectedTicket && (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-300">
              Digital Ticket Preview
            </span>
            <button
              type="button"
              onClick={() => setSelectedTicket(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close Preview
            </button>
          </div>
          <PrintableTicket booking={selectedTicket} />
        </div>
      )}

      {loading && bookings.length === 0 ? (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70" />
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="no-print rounded-2xl border border-white/10 bg-midnight-900/70 p-10 text-center">
          <CalendarCheck className="mx-auto h-10 w-10 text-slate-500" />
          <h2 className="mt-3 text-lg font-semibold text-white">No bookings yet</h2>
          <p className="mt-1 text-sm text-slate-400">
            Select seats for Neon Nights Music Festival to create your first booking.
          </p>
          <button
            type="button"
            onClick={onBookSeats}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-500 transition"
          >
            <Ticket className="h-4 w-4" />
            <span>Browse Available Seats</span>
          </button>
        </div>
      ) : (
        <div className="no-print space-y-4">
          {bookings.map((booking) => (
            <article
              key={booking.id}
              className="rounded-2xl border border-white/10 bg-midnight-900/90 p-5 shadow-lg transition hover:border-purple-500/30"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-purple-300">
                      {booking.bookingReference}
                    </span>
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      {booking.status}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-white">{booking.eventName}</h3>
                  <p className="text-xs text-slate-400">
                    Booking ID: <span className="font-mono">{booking.id}</span> •{' '}
                    {formatEventDate(booking.createdAtUtc)}
                  </p>
                </div>

                <div className="text-right">
                  <span className="block text-xs text-slate-400">Amount Paid</span>
                  <span className="font-mono text-lg font-bold text-white">
                    {formatINR(booking.totalAmountInPaise)}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-slate-400 mr-1">Seats:</span>
                  {booking.seats.map((seat) => (
                    <span
                      key={seat.seatId}
                      className="rounded-md border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-purple-200"
                    >
                      {seat.seatNumber}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedTicket(booking)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>View / Print Pass</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
