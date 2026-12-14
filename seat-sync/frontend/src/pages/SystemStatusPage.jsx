import { useEffect, useState } from 'react';
import {
  RefreshCw,
  Server,
  Users,
  ShieldCheck,
  Database,
  Clock,
  Terminal,
  Copy,
  Activity,
} from 'lucide-react';
import { api, formatDateTimeIST } from '../services/api';

const CONCURRENCY_POWERSHELL = `$jobs = 1..5 | ForEach-Object {
  Start-Job -ScriptBlock {
    param($i)
    $h = @{ "X-Session-Id" = "race-user-$i-0001" }
    try {
      $r = Invoke-RestMethod -Uri "http://localhost:5000/api/reservations" -Method Post -Headers $h -ContentType "application/json" -Body '{"eventId":"neon-nights-2026","seatIds":["neon-nights-2026-D5"]}'
      "User $i -> 201 CREATED ($($r.id))"
    } catch {
      "User $i -> CONFLICT ($($_.Exception.Response.StatusCode.value__))"
    }
  } -ArgumentList $_
}
$jobs | Wait-Job | Receive-Job
$jobs | Remove-Job`;

export function SystemStatusPage({ sessionId, onToast }) {
  const [status, setStatus] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);
  const [lastSync, setLastSync] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadStatus = async () => {
    setLoading(true);
    const start = performance.now();
    try {
      const data = await api.getSystemStatus(sessionId);
      setLatencyMs(Math.round(performance.now() - start));
      setStatus(data);
      setLastSync(new Date());
      setError(null);
    } catch (err) {
      setError(err.message || 'Unable to reach backend API.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
    const timer = setInterval(loadStatus, 4000);
    return () => clearInterval(timer);
  }, [sessionId]);

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(CONCURRENCY_POWERSHELL);
      onToast?.('Copied PowerShell concurrency test command.', 'success');
    } catch {
      onToast?.('Failed to copy command.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
            <Activity className="h-3.5 w-3.5" />
            <span>Live Telemetry &amp; Engineering Demo</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
            System Status &amp; Architecture Guarantees
          </h1>
          <p className="text-xs text-slate-400">
            Real-time database inventory counts derived directly from SQLite. No fabricated metrics
            or private customer data exposed.
          </p>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-midnight-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-midnight-800 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Health & Sync Bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-midnight-900/90 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Server className="h-4 w-4 text-emerald-400" />
            <span>Backend API</span>
          </div>
          <p className="mt-1 font-mono text-lg font-bold text-emerald-300">
            {status?.backendStatus || 'checking…'}
          </p>
        </div>

        <div className="rounded-2xl border border-cyan-500/30 bg-midnight-900/90 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Database className="h-4 w-4 text-cyan-400" />
            <span>SQLite WAL Database</span>
          </div>
          <p className="mt-1 font-mono text-lg font-bold text-cyan-300">
            {status?.databaseStatus || 'checking…'}
          </p>
        </div>

        <div className="rounded-2xl border border-purple-500/30 bg-midnight-900/90 p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-4 w-4 text-purple-400" />
            <span>Measured API Latency</span>
          </div>
          <p className="mt-1 font-mono text-lg font-bold text-purple-200">
            {latencyMs !== null ? `${latencyMs} ms` : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-midnight-900/90 p-4">
          <span className="block text-xs text-slate-400">Last Synchronization</span>
          <p className="mt-1 text-xs font-semibold text-slate-200">
            {lastSync ? lastSync.toLocaleTimeString() : '—'}
          </p>
          {status?.serverTimeUtc && (
            <span className="block text-[11px] text-slate-500">
              Server: {formatDateTimeIST(status.serverTimeUtc)}
            </span>
          )}
        </div>
      </div>

      {/* Live Inventory Metrics */}
      {status && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricCard label="Total Seats" value={status.totalSeats} tone="slate" />
          <MetricCard label="Available Seats" value={status.availableSeats} tone="emerald" />
          <MetricCard label="Currently Held Seats" value={status.heldSeats} tone="amber" />
          <MetricCard label="Sold Seats" value={status.soldSeats} tone="rose" />
          <MetricCard label="Active Reservations" value={status.activeReservations} tone="purple" />
          <MetricCard label="Expired Reservations" value={status.expiredReservations} tone="slate" />
          <MetricCard label="Confirmed Bookings" value={status.confirmedBookings} tone="indigo" />
          <MetricCard label="Successful Payments" value={status.successfulPayments} tone="emerald" />
        </div>
      )}

      {/* Developer Engineering Guarantees */}
      <section className="rounded-2xl border border-white/10 bg-midnight-900/85 p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-bold text-white">
            Developer Architecture &amp; Concurrency Guarantees
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2 text-xs leading-relaxed text-slate-300">
          <div className="rounded-xl border border-white/10 bg-midnight-950/60 p-4 space-y-1.5">
            <h3 className="font-bold text-purple-200">1. Atomic Transactions &amp; BEGIN IMMEDIATE</h3>
            <p>
              Every hold, cancellation, expiration, and payment runs inside a serialized{' '}
              <code className="text-purple-300">BEGIN IMMEDIATE</code> SQLite WAL transaction with{' '}
              <code className="text-purple-300">busy_timeout=5000</code> and bounded transient lock
              retries, eliminating read-to-write upgrade deadlocks.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-midnight-950/60 p-4 space-y-1.5">
            <h3 className="font-bold text-purple-200">2. Conditional Seat Updates &amp; DB Constraints</h3>
            <p>
              Seat locks require{' '}
              <code className="text-emerald-300">WHERE Status = &apos;AVAILABLE&apos;</code> and
              verify exact row counts (zero partial holds). Confirmed seats are protected by{' '}
              <code className="text-emerald-300">UNIQUE (EventId, SeatId)</code> on{' '}
              <code className="text-slate-200">BookingSeats</code>.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-midnight-950/60 p-4 space-y-1.5">
            <h3 className="font-bold text-purple-200">3. Automatic Expiration &amp; Race Protection</h3>
            <p>
              <code className="text-cyan-300">ReservationExpiryWorker</code> sweeps every 5s and
              releases only seats matching <code className="text-cyan-300">HoldId = @resId AND Status = &apos;HELD&apos;</code>.
              Requests also enforce expiration synchronously inside write transactions.
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-midnight-950/60 p-4 space-y-1.5">
            <h3 className="font-bold text-purple-200">4. Payment Idempotency &amp; Rollback</h3>
            <p>
              Scoped <code className="text-amber-300">(SessionId, IdempotencyKey)</code> records +{' '}
              <code className="text-amber-300">RequestHash</code> replay confirmed bookings safely,
              while simulated declines roll back without creating bookings or losing the active hold.
            </p>
          </div>
        </div>
      </section>

      {/* Concurrent Demo Instructions */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-midnight-900/85 p-6 space-y-3 text-xs text-slate-300">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Users className="h-4 w-4 text-purple-400" />
            <span>Two-Browser Concurrent Booking Demo</span>
          </div>
          <ol className="list-decimal list-inside space-y-2 text-slate-300">
            <li>
              Open <code className="text-purple-300">{window.location.origin}</code> in a normal
              window (Session A).
            </li>
            <li>
              Open a second Incognito/Private window (Session B) — or click{' '}
              <strong>New User</strong> in the navbar.
            </li>
            <li>
              Select the exact same seat (e.g., <code className="text-white">B2</code>) in both
              windows and click <strong>Reserve Seats</strong> simultaneously.
            </li>
            <li>
              Only one user receives <code className="text-emerald-300">201 Created</code> and enters
              Checkout; the other receives <code className="text-rose-300">409 Conflict</code> and
              refreshes availability.
            </li>
          </ol>
        </div>

        <div className="rounded-2xl border border-white/10 bg-midnight-900/85 p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Terminal className="h-4 w-4 text-cyan-400" />
              <span>Reproducible CLI Race Command (PowerShell)</span>
            </div>
            <button
              type="button"
              onClick={copyCommand}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
            >
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-midnight-950 p-3 font-mono text-[11px] text-slate-300">
            {CONCURRENCY_POWERSHELL}
          </pre>
        </div>
      </section>
    </div>
  );
}

function MetricCard({ label, value, tone }) {
  const toneClasses = {
    emerald: 'border-emerald-500/30 text-emerald-300',
    amber: 'border-amber-500/30 text-amber-300',
    rose: 'border-rose-500/30 text-rose-300',
    purple: 'border-purple-500/30 text-purple-300',
    indigo: 'border-indigo-500/30 text-indigo-300',
    slate: 'border-white/10 text-slate-200',
  };

  return (
    <div className={`rounded-2xl border bg-midnight-900/85 px-4 py-3 ${toneClasses[tone] || toneClasses.slate}`}>
      <span className="block text-[11px] text-slate-400">{label}</span>
      <span className="mt-1 block font-mono text-2xl font-extrabold">{value}</span>
    </div>
  );
}
