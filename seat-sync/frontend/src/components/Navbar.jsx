import { Ticket, Activity, Sparkles, UserPlus, CalendarCheck } from 'lucide-react';

export function Navbar({
  currentView,
  onNavigate,
  bookingsCount,
  sessionId,
  onRotateSession,
  showSystemPanel,
  onToggleSystemPanel,
}) {
  const shortSession = sessionId ? `${sessionId.slice(0, 11)}…` : 'anonymous';

  return (
    <header className="no-print sticky top-0 z-40 border-b border-white/10 bg-midnight-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-lg"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-indigo-600 shadow-lg shadow-purple-600/25">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="block text-lg font-bold tracking-tight text-white">SeatSync</span>
            <span className="block text-xs text-slate-400">Your Seat. Your Moment.</span>
          </div>
        </button>

        <nav className="flex flex-wrap items-center gap-2" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              currentView === 'dashboard' || currentView === 'checkout' || currentView === 'confirmation'
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
            }`}
          >
            <Ticket className="h-4 w-4" />
            <span>Book Seats</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('bookings')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              currentView === 'bookings'
                ? 'bg-purple-600/20 text-purple-200 border border-purple-500/40'
                : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
            }`}
          >
            <CalendarCheck className="h-4 w-4" />
            <span>My Bookings</span>
            {bookingsCount > 0 && (
              <span className="rounded-full bg-purple-600 px-2 py-0.5 text-xs font-semibold text-white">
                {bookingsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleSystemPanel}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition border ${
              showSystemPanel
                ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                : 'border-white/10 bg-midnight-800/70 text-slate-300 hover:bg-midnight-700 hover:text-white'
            }`}
          >
            <Activity className="h-4 w-4" />
            <span className="hidden sm:inline">System Status</span>
          </button>

          <div className="hidden md:flex items-center gap-2 rounded-lg border border-white/10 bg-midnight-900 px-3 py-1.5 text-xs text-slate-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
            <span className="font-mono text-slate-400" title={`Active Demo Session: ${sessionId}`}>
              {shortSession}
            </span>
            <button
              type="button"
              onClick={onRotateSession}
              title="Switch to a fresh demo user session (useful for testing concurrent holds)"
              className="ml-1 inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-purple-600/40 hover:text-white transition"
            >
              <UserPlus className="h-3 w-3" />
              <span>New User</span>
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
