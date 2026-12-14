import { Sparkles, ShieldCheck } from 'lucide-react';

export function Footer({ onNavigate }) {
  return (
    <footer className="no-print border-t border-white/10 bg-midnight-950/90 mt-12">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-purple-400" />
              <span className="font-bold text-white">SeatSync</span>
              <span className="text-xs text-slate-500">• Your Seat. Your Moment.</span>
            </div>
            <p className="text-xs text-slate-400 max-w-md">
              High-concurrency concert booking platform powered by ASP.NET Core 8, atomic SQLite
              transactions, genuine QR &amp; PDF ticketing, and idempotent simulated payments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hover:text-white transition"
            >
              Book Seats
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bookings')}
              className="hover:text-white transition"
            >
              My Bookings
            </button>
            <button
              type="button"
              onClick={() => onNavigate('status')}
              className="hover:text-white transition"
            >
              System Status
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500/80" />
            Demonstration platform — simulated payments &amp; non-entry demo tickets only.
          </span>
          <span>Neon Nights Music Festival • Starlight Dome Arena, Bengaluru</span>
        </div>
      </div>
    </footer>
  );
}
