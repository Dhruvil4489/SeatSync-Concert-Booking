import { Loader2, Lock, Trash2, AlertTriangle, Ticket } from 'lucide-react';
import { formatINR } from '../services/api';

export function BookingSummary({
  selectedSeats,
  maxSeats,
  onRemoveSeat,
  onClearSelection,
  onReserve,
  reserving,
  conflictError,
}) {
  const totalInPaise = selectedSeats.reduce((sum, seat) => sum + seat.priceInPaise, 0);

  return (
    <aside className="rounded-2xl border border-white/10 bg-midnight-900/90 p-5 shadow-2xl lg:sticky lg:top-24">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white">Booking Summary</h2>
          <p className="text-xs text-slate-400">
            Select up to {maxSeats} seats per reservation
          </p>
        </div>
        {selectedSeats.length > 0 && (
          <button
            type="button"
            onClick={onClearSelection}
            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
          >
            Clear Selection
          </button>
        )}
      </div>

      {conflictError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{conflictError}</span>
        </div>
      )}

      {selectedSeats.length === 0 ? (
        <div className="py-10 text-center">
          <Ticket className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-2.5 text-sm font-semibold text-slate-300">No seats selected yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Click any green available seat on the arena map to lock your spot.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {selectedSeats.map((seat) => (
            <div
              key={seat.id}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-midnight-800/80 px-3 py-2.5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-white">{seat.seatNumber}</span>
                  <span className="rounded bg-purple-500/20 px-2 py-0.5 text-[11px] font-medium text-purple-200">
                    {seat.section}
                  </span>
                </div>
                <span className="text-xs text-slate-400">Row {seat.rowNumber}</span>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-semibold text-slate-100">
                  {formatINR(seat.priceInPaise)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveSeat(seat.id)}
                  aria-label={`Remove seat ${seat.seatNumber}`}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-rose-300 transition"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 border-t border-white/10 pt-4 space-y-2 text-sm">
        <div className="flex justify-between text-slate-400">
          <span>Tickets Selected</span>
          <span className="font-mono">{selectedSeats.length} / {maxSeats}</span>
        </div>
        <div className="flex justify-between text-slate-400">
          <span>Booking Fees</span>
          <span className="text-emerald-300 font-medium">₹0 (No extra fees)</span>
        </div>
        <div className="flex justify-between pt-1 text-base font-bold text-white">
          <span>Total Amount</span>
          <span className="font-mono text-emerald-300">{formatINR(totalInPaise)}</span>
        </div>
      </div>

      <button
        type="button"
        disabled={selectedSeats.length === 0 || reserving}
        onClick={onReserve}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-purple-600/30 transition hover:from-purple-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
      >
        {reserving ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Locking Seats Atomically…</span>
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" />
            <span>Reserve Seats &amp; Checkout</span>
          </>
        )}
      </button>

      <p className="mt-3 text-center text-[11px] text-slate-500">
        Authoritative server hold locks seats for 2 minutes while you enter details &amp; pay.
      </p>
    </aside>
  );
}
