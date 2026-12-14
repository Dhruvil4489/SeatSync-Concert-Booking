import { useEffect, useState } from 'react';
import { RefreshCw, Server, Users, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

export function DemoStatusPanel({ sessionId, onClose }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const data = await api.getSystemStatus(sessionId);
      setStatus(data);
      setError(null);
    } catch (err) {
      setError(err.message || 'Unable to load system status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 4000);
    return () => clearInterval(timer);
  }, [sessionId]);

  return (
    <section
      aria-label="System Status and Concurrency Demo"
      className="no-print border-b border-indigo-500/30 bg-midnight-900/95"
    >
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-white">
              Live Database Inventory &amp; Concurrency Status
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadStatus}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:text-white"
            >
              Hide
            </button>
          </div>
        </div>

        {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}

        {status && (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Available Seats" value={status.availableSeats} tone="emerald" />
            <StatCard label="Held Seats" value={status.heldSeats} tone="amber" />
            <StatCard label="Sold Seats" value={status.soldSeats} tone="rose" />
            <StatCard label="Active Holds" value={status.activeReservations} tone="purple" />
            <StatCard label="Expired Holds" value={status.expiredReservations} tone="slate" />
            <StatCard label="Confirmed Bookings" value={status.confirmedBookings} tone="indigo" />
          </div>
        )}

        <div className="mt-3 grid gap-3 md:grid-cols-2 text-xs text-slate-300">
          <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-midnight-800/70 p-3">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-purple-400" />
            <div>
              <p className="font-semibold text-white">How to Demo Two Users Competing for One Seat</p>
              <p className="mt-0.5 text-slate-400">
                Open a second private/incognito window at <code className="text-purple-300">{window.location.origin}</code>{' '}
                (or click <strong>New User</strong> in the navbar). Select the same seat in both sessions and click{' '}
                <strong>Reserve Seats</strong>—SQLite <code className="text-purple-300">BEGIN IMMEDIATE</code> allows only one winner and returns{' '}
                <code className="text-rose-300">409 Conflict</code> to the second user.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-midnight-800/70 p-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="font-semibold text-white">Authoritative Server Guarantees</p>
              <p className="mt-0.5 text-slate-400">
                Hold timers expire automatically via background worker + request-time enforcement. Payments use scoped{' '}
                <code className="text-emerald-300">(SessionId, IdempotencyKey)</code> keys and unique{' '}
                <code className="text-emerald-300">(EventId, SeatId)</code> booking constraints.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StatCard({ label, value, tone }) {
  const toneClasses = {
    emerald: 'border-emerald-500/30 text-emerald-300',
    amber: 'border-amber-500/30 text-amber-300',
    rose: 'border-rose-500/30 text-rose-300',
    purple: 'border-purple-500/30 text-purple-300',
    indigo: 'border-indigo-500/30 text-indigo-300',
    slate: 'border-white/10 text-slate-300',
  };

  return (
    <div className={`rounded-xl border bg-midnight-800/80 px-3 py-2 ${toneClasses[tone] || toneClasses.slate}`}>
      <span className="block text-[11px] text-slate-400">{label}</span>
      <span className="mt-0.5 block font-mono text-lg font-bold">{value}</span>
    </div>
  );
}
