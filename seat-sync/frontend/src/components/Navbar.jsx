import { useState } from 'react';
import {
  Ticket,
  Activity,
  Sparkles,
  UserPlus,
  CalendarCheck,
  Menu,
  X,
} from 'lucide-react';

export function Navbar({
  currentView,
  onNavigate,
  bookingsCount,
  sessionId,
  onRotateSession,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const shortSession = sessionId ? `${sessionId.slice(0, 12)}…` : 'anonymous';

  const handleNav = (view) => {
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  const isBookingFlow =
    currentView === 'dashboard' || currentView === 'checkout' || currentView === 'confirmation';

  return (
    <header className="no-print sticky top-0 z-40 border-b border-white/10 bg-midnight-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-xl"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 via-violet-600 to-indigo-600 shadow-lg shadow-purple-600/30">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="block text-lg font-extrabold tracking-tight text-white">SeatSync</span>
            <span className="block text-[11px] font-medium text-slate-400">
              Your Seat. Your Moment.
            </span>
          </div>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-2" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              isBookingFlow
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40 shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
            }`}
          >
            <Ticket className="h-4 w-4" />
            <span>Concert &amp; Seats</span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('bookings')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              currentView === 'bookings'
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40 shadow-sm'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
            }`}
          >
            <CalendarCheck className="h-4 w-4" />
            <span>My Bookings</span>
            {bookingsCount > 0 && (
              <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs font-bold text-white">
                {bookingsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNav('status')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition border ${
              currentView === 'status'
                ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                : 'border-white/10 bg-midnight-900/80 text-slate-300 hover:bg-midnight-800 hover:text-white'
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>System Status</span>
          </button>

          <div className="ml-1 flex items-center gap-2 rounded-xl border border-white/10 bg-midnight-900 px-3 py-1.5 text-xs text-slate-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            <span className="font-mono text-slate-400" title={`Active Demo Session: ${sessionId}`}>
              {shortSession}
            </span>
            <button
              type="button"
              onClick={onRotateSession}
              title="Switch to a fresh demo user session to test concurrent booking"
              className="ml-1 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-purple-600/40 hover:text-white transition"
            >
              <UserPlus className="h-3 w-3" />
              <span>New User</span>
            </button>
          </div>
        </nav>

        {/* Mobile Hamburger */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle navigation menu"
          className="inline-flex md:hidden items-center justify-center rounded-xl border border-white/10 bg-midnight-900 p-2 text-slate-200 hover:bg-midnight-800"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-white/10 bg-midnight-950 px-4 py-3 space-y-2">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
              isBookingFlow
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Ticket className="h-4 w-4" />
            <span>Concert &amp; Seats</span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('bookings')}
            className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium ${
              currentView === 'bookings'
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <CalendarCheck className="h-4 w-4" />
              <span>My Bookings</span>
            </span>
            {bookingsCount > 0 && (
              <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs font-bold text-white">
                {bookingsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNav('status')}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
              currentView === 'status'
                ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>System Status</span>
          </button>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-midnight-900 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="font-mono text-slate-400">{shortSession}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onRotateSession();
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-purple-600/30 px-2.5 py-1 font-semibold text-purple-200"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Switch Demo User</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
