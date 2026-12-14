import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  CreditCard,
  Loader2,
  ShieldAlert,
  Smartphone,
  Wallet,
  CheckCircle2,
  XCircle,
  Lock,
  ChevronDown,
  ChevronUp,
  Edit3,
} from 'lucide-react';
import {
  api,
  ApiError,
  createIdempotencyKey,
  formatEventDate,
  formatEventTime,
  formatINR,
} from '../services/api';
import { useCountdown } from '../hooks/useCountdown';
import { CheckoutStepper } from '../components/CheckoutStepper';
import { CustomerDetailsForm } from '../components/CustomerDetailsForm';

const PAYMENT_METHODS = [
  {
    id: 'Simulated UPI',
    label: 'Simulated UPI',
    description: 'Instant demo confirmation — no real UPI PIN or payable QR required',
    badge: 'Instant Demo',
    icon: Smartphone,
  },
  {
    id: 'Simulated Debit/Credit Card',
    label: 'Simulated Debit / Credit Card',
    description: 'Fictional Demo Card •••• •••• •••• 4242 — zero real card, CVV, or OTP collected',
    badge: 'Demo Card',
    icon: CreditCard,
  },
  {
    id: 'Simulated Demo Wallet',
    label: 'Simulated Demo Wallet',
    description: 'Local demonstration wallet balance — not a real financial service',
    badge: 'Demo Only',
    icon: Wallet,
  },
];

export function CheckoutPage({
  reservation: initialReservation,
  sessionId,
  onBackToSeats,
  onReservationUpdated,
  onReservationCancelled,
  onPaymentSucceeded,
}) {
  const [reservation, setReservation] = useState(initialReservation);
  const [step, setStep] = useState(() => (initialReservation?.customer ? 3 : 2));
  const [customerDraft, setCustomerDraft] = useState(() => initialReservation?.customer || null);
  const [attendeeDraft, setAttendeeDraft] = useState(() => {
    const map = {};
    for (const s of initialReservation?.seats || []) {
      if (s.attendeeName) map[s.seatId] = s.attendeeName;
    }
    return map;
  });

  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0].id);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [showDevTesting, setShowDevTesting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setReservation(initialReservation);
    setCustomerDraft(initialReservation?.customer || null);
    setStep(initialReservation?.customer ? 3 : 2);
    setIdempotencyKey(createIdempotencyKey());
    setError(null);
  }, [initialReservation?.id]);

  const { formatted, progressPercent, isExpired } = useCountdown(
    reservation?.expiresAtUtc,
    reservation?.serverTimeUtc,
    reservation?.createdAtUtc
  );

  // Sync authoritative server status if the countdown reaches 00:00
  useEffect(() => {
    if (!reservation || !isExpired || reservation.status !== 'ACTIVE') return;
    let active = true;
    api
      .getReservation(reservation.id, sessionId)
      .then((updated) => {
        if (active) {
          setReservation(updated);
          onReservationUpdated?.(updated);
        }
      })
      .catch(() => {
        // Ignore transient sync error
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
          Select Seats
        </button>
      </div>
    );
  }

  const effectiveExpired = isExpired || reservation.status === 'EXPIRED';

  const handleSaveCustomer = async (customerPayload) => {
    if (savingCustomer || effectiveExpired) return;
    setSavingCustomer(true);
    setError(null);

    try {
      const updated = await api.updateReservationCustomer(
        reservation.id,
        customerPayload,
        sessionId
      );
      setReservation(updated);
      setCustomerDraft(updated.customer || customerPayload);
      setAttendeeDraft(customerPayload.attendeeNames || {});
      onReservationUpdated?.(updated);
      setStep(3);
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) {
        setReservation((prev) => ({ ...prev, status: 'EXPIRED' }));
      }
      setError(err.message || 'Could not save customer details.');
    } finally {
      setSavingCustomer(false);
    }
  };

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
          customer: customerDraft
            ? {
                fullName: customerDraft.fullName,
                email: customerDraft.email,
                phoneCountryCode: customerDraft.phoneCountryCode,
                phoneNumber: customerDraft.phoneNumber,
                attendeeNames: attendeeDraft,
              }
            : null,
        },
        sessionId
      );
      onPaymentSucceeded(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) {
        setReservation((prev) => ({ ...prev, status: 'EXPIRED' }));
      }
      if (err instanceof ApiError && err.code === 'PAYMENT_FAILED') {
        // Fresh idempotency key for user's retry after a simulated decline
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
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToSeats}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Seat Map</span>
        </button>

        {!effectiveExpired && (
          <button
            type="button"
            disabled={cancelling || paying}
            onClick={handleCancel}
            className="text-xs font-medium text-slate-400 hover:text-rose-300 transition"
          >
            {cancelling ? 'Releasing Seats…' : 'Cancel Hold & Release Seats'}
          </button>
        )}
      </div>

      <CheckoutStepper activeStep={step} />

      {/* Persistent Server-Controlled Countdown Banner */}
      <div
        className={`rounded-2xl border p-5 transition ${
          effectiveExpired
            ? 'border-rose-500/45 bg-rose-500/10'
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
                  ? 'Reservation Expired — Seats Released'
                  : 'Seats Temporarily Locked — Complete Checkout Before Timer Ends'}
              </h2>
              <p className="text-xs text-slate-300">
                {effectiveExpired
                  ? 'Your reservation window ended and held seats have returned to general sale.'
                  : 'Countdown is synchronized with the backend server and continues across checkout steps.'}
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

        {effectiveExpired && (
          <div className="mt-4">
            <button
              type="button"
              onClick={onBackToSeats}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-500 transition"
            >
              <span>Return to Seat Selection</span>
            </button>
          </div>
        )}
      </div>

      {error && step === 3 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        {/* Left: Active Step Form */}
        <div className="lg:col-span-3 space-y-5">
          {step === 2 ? (
            <CustomerDetailsForm
              seats={reservation.seats}
              initialValues={{
                fullName: customerDraft?.fullName || '',
                email: customerDraft?.email || '',
                phoneCountryCode: customerDraft?.phoneCountryCode || '+91',
                phoneNumber: customerDraft?.phoneNumber || '',
                attendeeNames: attendeeDraft,
              }}
              submitting={savingCustomer}
              disabled={effectiveExpired}
              serverError={error}
              onSubmit={handleSaveCustomer}
            />
          ) : (
            <div className="rounded-2xl border border-white/10 bg-midnight-900/90 p-6 space-y-5 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Secure Checkout • Step 3 of 4</span>
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-white">Select Simulated Payment Method</h2>
                </div>
                <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-3 py-1 text-[11px] font-semibold text-indigo-200">
                  Demonstration Checkout
                </span>
              </div>

              {/* Customer Summary Chip */}
              {customerDraft && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-midnight-950/60 px-4 py-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Ticket Holder</span>
                    <span className="font-semibold text-white">{customerDraft.fullName}</span>
                    <span className="mx-2 text-slate-600">•</span>
                    <span className="text-slate-300">{customerDraft.email}</span>
                    <span className="mx-2 text-slate-600">•</span>
                    <span className="font-mono text-slate-300">
                      {customerDraft.phoneCountryCode} {customerDraft.phoneNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={paying || effectiveExpired}
                    onClick={() => {
                      setError(null);
                      setStep(2);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-purple-200 hover:bg-white/10"
                  >
                    <Edit3 className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                </div>
              )}

              {/* Payment Options */}
              <div className="space-y-3">
                {PAYMENT_METHODS.map((method) => {
                  const Icon = method.icon;
                  const selected = paymentMethod === method.id;
                  return (
                    <label
                      key={method.id}
                      className={`flex cursor-pointer items-start gap-3.5 rounded-xl border p-4 transition ${
                        selected
                          ? 'border-purple-400 bg-purple-500/15 shadow-sm shadow-purple-500/20'
                          : 'border-white/10 bg-midnight-800/60 hover:border-white/25'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={method.id}
                        checked={selected}
                        disabled={effectiveExpired || paying}
                        onChange={() => setPaymentMethod(method.id)}
                        className="mt-1 accent-purple-500"
                      />
                      <Icon className="mt-0.5 h-5 w-5 text-purple-300 shrink-0" />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white">{method.label}</span>
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                            {method.badge}
                          </span>
                        </div>
                        <span className="mt-0.5 block text-xs text-slate-400">
                          {method.description}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-100">
                <strong>Simulated Payment Notice:</strong> Clicking Pay Now executes an atomic,
                idempotent local booking transaction. No real UPI PIN, card number, CVV, OTP, or
                bank credentials are requested or stored.
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between pt-1">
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
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 transition"
                >
                  {paying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Processing &amp; Confirming Seats…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Pay Now • {formatINR(reservation.totalAmountInPaise)}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Developer Testing Section (kept tucked away cleanly) */}
              <div className="rounded-xl border border-white/10 bg-midnight-950/60">
                <button
                  type="button"
                  onClick={() => setShowDevTesting((prev) => !prev)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-200"
                >
                  <span>Developer Testing Options (Idempotency &amp; Failure Rollback)</span>
                  {showDevTesting ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {showDevTesting && (
                  <div className="border-t border-white/10 p-4 space-y-3 text-xs">
                    <label className="flex items-center gap-2.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={simulateFailure}
                        onChange={(e) => setSimulateFailure(e.target.checked)}
                        className="accent-rose-500"
                      />
                      <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                      <span>
                        Simulate declined payment (verifies rollback &amp; keeps hold active for retry)
                      </span>
                    </label>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      Idempotency-Key: {idempotencyKey}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Persistent Order Summary */}
        <aside className="rounded-2xl border border-white/10 bg-midnight-900/90 p-6 lg:col-span-2 space-y-5 shadow-xl lg:sticky lg:top-24">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-purple-300">
              Order Summary
            </span>
            <h3 className="mt-1 text-lg font-bold text-white">{reservation.eventName}</h3>
            <p className="text-xs text-slate-400">
              {reservation.venue} • {formatEventDate(reservation.eventDate)} •{' '}
              {formatEventTime(reservation.eventDate)}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-midnight-950/60 px-3.5 py-2.5 text-xs">
            <span className="text-slate-400">Reservation ID: </span>
            <span className="font-mono font-semibold text-slate-200">{reservation.id}</span>
          </div>

          <div className="space-y-2.5">
            {reservation.seats.map((seat) => (
              <div
                key={seat.seatId}
                className="flex items-center justify-between text-sm text-slate-200"
              >
                <div>
                  <span className="font-mono font-bold text-white">{seat.seatNumber}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {seat.section} • Row {seat.rowNumber}
                  </span>
                  {attendeeDraft[seat.seatId] && (
                    <span className="block text-[11px] text-purple-300">
                      Attendee: {attendeeDraft[seat.seatId]}
                    </span>
                  )}
                </div>
                <span className="font-mono font-semibold">{formatINR(seat.priceInPaise)}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-white/10 pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-400">
              <span>Tickets ({reservation.seats.length})</span>
              <span className="font-mono">{formatINR(reservation.totalAmountInPaise)}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Convenience &amp; Platform Fees</span>
              <span className="text-emerald-300 font-medium">₹0</span>
            </div>
            <div className="flex justify-between pt-1 text-base font-bold text-white">
              <span>Final Payable</span>
              <span className="font-mono text-emerald-300">
                {formatINR(reservation.totalAmountInPaise)}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
