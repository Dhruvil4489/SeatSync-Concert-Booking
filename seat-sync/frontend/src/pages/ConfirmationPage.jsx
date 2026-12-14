import { CheckCircle2, CalendarCheck, Ticket } from 'lucide-react';
import { formatEventDate, formatINR } from '../services/api';
import { PrintableTicket } from '../components/PrintableTicket';

export function ConfirmationPage({ paymentResult, onViewBookings, onBookMore }) {
  const booking = paymentResult?.booking;

  if (!booking) {
    return null;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="no-print rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-6 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
        <h1 className="mt-3 text-2xl font-extrabold text-white sm:text-3xl">
          Booking Successful!
        </h1>
        <p className="mt-1 text-sm text-emerald-200">
          Your seats are permanently confirmed under reference{' '}
          <strong className="font-mono">{booking.bookingReference}</strong>.
        </p>
      </div>

      <PrintableTicket booking={booking} />

      <div className="no-print grid gap-4 rounded-2xl border border-white/10 bg-midnight-900/80 p-5 text-sm sm:grid-cols-2">
        <div>
          <span className="block text-xs text-slate-400">Booking ID</span>
          <span className="font-mono font-semibold text-slate-200">{booking.id}</span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Payment Status</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
            {booking.paymentStatus} (Simulated)
          </span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Amount Paid</span>
          <span className="font-mono font-semibold text-white">
            {formatINR(booking.totalAmountInPaise)}
          </span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Booked At</span>
          <span className="text-slate-200">{formatEventDate(booking.createdAtUtc)}</span>
        </div>
      </div>

      <div className="no-print flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={onViewBookings}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:from-purple-500 hover:to-indigo-500 transition"
        >
          <CalendarCheck className="h-4 w-4" />
          <span>View My Bookings</span>
        </button>

        <button
          type="button"
          onClick={onBookMore}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
        >
          <Ticket className="h-4 w-4" />
          <span>Back to Seat Map</span>
        </button>
      </div>
    </div>
  );
}
