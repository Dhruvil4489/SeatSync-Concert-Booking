import { useMemo } from 'react';
import { Printer, Sparkles } from 'lucide-react';
import { formatEventDate, formatINR } from '../services/api';

// Generates a deterministic visual 21x21 QR-like matrix encoding ONLY the booking reference string.
function buildReferenceMatrix(reference) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (top, left) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[top + r][left + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < reference.length; i++) {
    hash ^= reference.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash & 1) === 1;
    }
  }

  return grid;
}

export function PrintableTicket({ booking }) {
  const matrix = useMemo(
    () => buildReferenceMatrix(booking.bookingReference || 'SS-DEMO'),
    [booking.bookingReference]
  );

  return (
    <div className="print-ticket rounded-2xl border border-purple-500/30 bg-midnight-900/95 p-6 shadow-2xl">
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-purple-500/40 bg-purple-500/15 px-3 py-1 text-xs font-semibold text-purple-200">
            <Sparkles className="h-3.5 w-3.5" />
            <span>SeatSync Digital Pass</span>
          </div>

          <h3 className="text-2xl font-bold text-white">{booking.eventName}</h3>
          <p className="text-sm text-slate-300">
            {booking.venue} • {formatEventDate(booking.eventDate)}
          </p>

          <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-3">
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                Booking Reference
              </span>
              <span className="font-mono text-sm font-bold text-purple-300">
                {booking.bookingReference}
              </span>
            </div>
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                Confirmed Seats
              </span>
              <span className="font-mono text-sm font-bold text-white">
                {booking.seats.map((s) => s.seatNumber).join(', ')}
              </span>
            </div>
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-slate-400">
                Amount Paid
              </span>
              <span className="font-mono text-sm font-bold text-emerald-300">
                {formatINR(booking.totalAmountInPaise)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center rounded-xl border border-white/10 bg-white p-3 shrink-0 self-start md:self-center">
          <svg
            width="108"
            height="108"
            viewBox="0 0 21 21"
            role="img"
            aria-label={`Booking reference badge for ${booking.bookingReference}`}
          >
            <rect width="21" height="21" fill="#ffffff" />
            {matrix.map((row, r) =>
              row.map((filled, c) =>
                filled ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0f172a" /> : null
              )
            )}
          </svg>
          <span className="mt-1.5 font-mono text-[10px] font-semibold text-slate-700">
            {booking.bookingReference}
          </span>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <span className="text-xs text-slate-400">
          Demo QR encodes non-sensitive booking reference only (not valid for real venue entry).
        </span>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print Ticket</span>
        </button>
      </div>
    </div>
  );
}
