import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  CreditCard,
  Loader2,
  ShieldAlert,
  Smartphone,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  api,
  ApiError,
  createIdempotencyKey,
  formatEventDate,
  formatINR,
} from '../services/api';
import { useCountdown } from '../hooks/useCountdown';

const PAYMENT_METHODS = [
  {
    id: 'Simulated UPI Instant Pay',
    label: 'Simulated UPI Instant Pay',
    description: 'Instant local demo confirmation — no bank details required',
    icon: Smartphone,
  },
  {
    id: 'Simulated Demo Card',
    label: 'Simulated Demo Card',
    description: 'Test card flow — zero real card numbers collected',
    icon: CreditCard,
  },
];

export function CheckoutPage({
  reservation: initialReservation,
  sessionId,
  onBackToSeats,
  onReservationCancelled,
  onPaymentSucceeded,
}) {
  const [reservation, setReservation] = useState(initialReservation);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0].id);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setReservation(initialReservation);
    setIdempotencyKey(createIdempotencyKey());
    setError(null);
  }, [initialReservation?.id]);

  const { formatted, progressPercent, isExpired } = useCountdown(
    reservation?.expiresAtUtc,
    reservation?.serverTimeUtc,
    reservation?.createdAtUtc
  );

  // Sync authoritative server status if the local countdown hits 00:00
  useEffect(() => {
    if (!reservation || !isExpired || reservation.status !== 'ACTIVE') return;
    let active = true;
    api
      .getReservation(reservation.id, sessionId)
      .then((updated) => {
        if (active) setReservation(updated);
      })
      .catch(() => {
        // Ignore transient fetch errors during expiry transition
      });
    return () => {
      active = false;
    };
  }, [isExpired, reservation?.id, reservation?.status, sessionId]);

  if (!reservation) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-midnight-900 p-8 text-center">
        <p className="text-slate-300">No active reservation selected.</p>
        <button
          type="button"
          onClick={onBackToSeats}
          className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Browse Seats
        </button>
      </div>
    );
  }

  const effectiveExpired = isExpired || reservation.status === 'EXPIRED';

  const handlePay = async () => {
    if (paying || effectiveExpired) return;
    setPaying(true);
    setError(null);

    try {
      const result = await api.payReservation(
        reservation.id,
        {
          idempotencyKey,
          paymentMethod,
          simulateFailure,
        },
        sessionId
      );
      onPaymentSucceeded(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) {
        setReservation((prev) => ({ ...prev, status: 'EXPIRED' }));
      }
      if (err instanceof ApiError && err.code === 'PAYMENT_FAILED') {
        // Generate a fresh key so the user can retry payment cleanly after a simulated decline.
        setIdempotencyKey(createIdempotencyKey());
        setSimulateFailure(false);
      }
      setError(err.message || 'Payment failed. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  const handleCancel = async () => {
    if (cancelling || paying) return;
    setCancelling(true);
    setError(null);

    try {
      await api.cancelReservation(reservation.id, sessionId);
      onReservationCancelled();
    } catch (err) {
      setError(err.message || 'Could not cancel reservation.');
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <button
        type="button"
        onClick={onBackToSeats}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Seat Map</span>
      </button>

      {/* Countdown Banner */}
      <div
        className={`rounded-2xl border p-5 transition ${
          effectiveExpired
            ? 'border-rose-500/40 bg-rose-500/10'
            : 'border-amber-400/35 bg-amber-500/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Clock
              className={`h-6 w-6 ${effectiveExpired ? 'text-rose-400' : 'text-amber-300'}`}
            />
            <div>
              <h2 className="text-base font-bold text-white">
                {effectiveExpired
                  ? 'Reservation Expired'
                  : 'Seats Held — Complete Payment Before Timer Ends'}
              </h2>
              <p className="text-xs text-slate-300">
                {effectiveExpired
                  ? 'Your hold expired and the seats have been released back to general availability.'
                  : 'Authoritative expiry is enforced by the backend server.'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="block text-[11px] uppercase tracking-wider text-slate-400">
              Time Remaining
            </span>
            <span
              className={`font-mono text-2xl font-extrabold ${
                effectiveExpired ? 'text-rose-300' : 'text-amber-200'
              }`}
            >
              {effectiveExpired ? '00:00' : formatted}
            </span>
          </div>
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-black/30">
          <div
            className={`h-full transition-all duration-300 ${
              effectiveExpired ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-400 to-purple-500'
            }`}
            style={{ width: `${effectiveExpired ? 0 : progressPercent}%` }}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Order Summary */}
        <div className="rounded-2xl border border-white/10 bg-midnight-900/90 p-6 lg:col-span-2 space-y-5">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-300">
              Order Summary
            </span>
            <h3 className="mt-1 text-lg font-bold text-white">{reservation.eventName}</h3>
            <p className="text-xs text-slate-400">
              {reservation.venue} • {formatEventDate(reservation.eventDate)}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-midnight-800/70 px-3.5 py-2.5 text-xs">
            <span className="text-slate-400">Reservation ID: </span>
            <span className="font-mono font-semibold text-slate-200">{reservation.id}</span>
          </div>

          <div className="space-y-2">
            {reservation.seats.map((seat) => (
              <div
                key={seat.seatId}
                className="flex items-center justify-between text-sm text-slate-200"
              >
                <span>
                  <strong className="font-mono">{seat.seatNumber}</strong>{' '}
                  <span className="text-xs text-slate-400">({seat.section})</span>
                </span>
                <span className="font-mono font-semibold">{formatINR(seat.priceInPaise)}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-white/10 pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-400">
              <span>Ticket Subtotal</span>
              <span className="font-mono">{formatINR(reservation.TotalAmountInPaise ?? reservation.totalAmountInPaise)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-white">
              <span>Total Payable</span>
              <span className="font-mono text-emerald-300">
                {formatINR(reservation.totalAmountInPaise)}
              </span>
            </div>
          </div>
        </div>

        {/* Simulated Payment Panel */}
        <div className="rounded-2xl border border-white/10 bg-midnight-900/90 p-6 lg:col-span-3 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white">Simulated Checkout</h3>
              <p className="text-xs text-slate-400">
                Demo payment processor — no real banking or card credentials are collected.
              </p>
            </div>
            <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200">
              Simulated Mode
            </span>
          </div>

          <div className="space-y-3">
            {PAYMENT_METHODS.map((method) => {
              const Icon = method.icon;
              const selected = paymentMethod === method.id;
              return (
                <label
                  key={method.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                    selected
                      ? 'border-purple-400 bg-purple-500/15'
                      : 'border-white/10 bg-midnight-800/60 hover:border-white/20'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={method.id}
                    checked={selected}
                    onChange={() => setPaymentMethod(method.id)}
                    className="mt-1 accent-purple-500"
                  />
                  <Icon className="mt-0.5 h-5 w-5 text-purple-300" />
                  <div>
                    <span className="block text-sm font-semibold text-white">{method.label}</span>
                    <span className="block text-xs text-slate-400">{method.description}</span>
                  </div>
                </label>
              );
            })}
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-midnight-800/50 px-3.5 py-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
              className="accent-rose-500"
            />
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              Simulate declined payment (verifies rollback &amp; keeps seat hold active for retry)
            </span>
          </label>

          <div className="rounded-xl border border-white/5 bg-black/25 px-3.5 py-2 text-[11px] text-slate-400 font-mono truncate">
            Idempotency-Key: {idempotencyKey}
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between pt-2">
            {effectiveExpired ? (
              <button
                type="button"
                onClick={onBackToSeats}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold text-white hover:bg-purple-500 transition"
              >
                <span>Select Seats Again</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={cancelling || paying}
                  onClick={handleCancel}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-rose-500/15 hover:border-rose-500/40 hover:text-rose-200 disabled:opacity-50 transition"
                >
                  {cancelling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Cancelling…</span>
                    </>
                  ) : (
                    <span>Cancel Reservation</span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={paying || cancelling || effectiveExpired}
                  onClick={handlePay}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 transition"
                >
                  {paying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Confirming Booking…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Pay Now • {formatINR(reservation.totalAmountInPaise)}</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
