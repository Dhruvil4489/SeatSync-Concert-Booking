import { useState } from 'react';
import { User, Mail, Phone, Users, ArrowRight, Loader2, ChevronDown, ChevronUp } from 'lucide-react';

const COUNTRY_CODES = [
  { code: '+91', label: '+91 (India)' },
  { code: '+1', label: '+1 (US/CA)' },
  { code: '+44', label: '+44 (UK)' },
  { code: '+65', label: '+65 (SG)' },
  { code: '+971', label: '+971 (UAE)' },
  { code: '+61', label: '+61 (AU)' },
];

export function validateCustomerForm(values) {
  const errors = {};
  const name = (values.fullName || '').trim();
  const email = (values.email || '').trim();
  const code = (values.phoneCountryCode || '+91').trim();
  const digits = (values.phoneNumber || '').replace(/\D/g, '');

  if (!name || name.length < 2) {
    errors.fullName = 'Please enter your full name (at least 2 characters).';
  } else if (/^[\s\W_]+$/.test(name) || /[<>]/.test(name)) {
    errors.fullName = 'Please enter a valid customer name.';
  }

  if (!email) {
    errors.email = 'Email address is required for booking confirmation.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.email = 'Please enter a valid email address (e.g. name@example.com).';
  }

  if (!digits) {
    errors.phoneNumber = 'Mobile number is required.';
  } else if (code === '+91' && digits.length !== 10) {
    errors.phoneNumber = 'Please enter a valid 10-digit Indian mobile number.';
  } else if (digits.length < 7 || digits.length > 15) {
    errors.phoneNumber = 'Please enter a valid mobile number (7–15 digits).';
  }

  return errors;
}

export function CustomerDetailsForm({
  seats,
  initialValues,
  submitting,
  disabled,
  serverError,
  onSubmit,
}) {
  const [fullName, setFullName] = useState(initialValues?.fullName || '');
  const [email, setEmail] = useState(initialValues?.email || '');
  const [phoneCountryCode, setPhoneCountryCode] = useState(
    initialValues?.phoneCountryCode || '+91'
  );
  const [phoneNumber, setPhoneNumber] = useState(initialValues?.phoneNumber || '');
  const [attendeeNames, setAttendeeNames] = useState(initialValues?.attendeeNames || {});
  const [showAttendees, setShowAttendees] = useState(false);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const errors = validateCustomerForm({ fullName, email, phoneCountryCode, phoneNumber });
  const showErr = (field) => (submitAttempted || touched[field]) && errors[field];

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (Object.keys(errors).length > 0 || submitting || disabled) return;

    const cleanedAttendees = {};
    for (const [seatId, val] of Object.entries(attendeeNames)) {
      if (val && val.trim()) {
        cleanedAttendees[seatId] = val.trim();
      }
    }

    onSubmit({
      fullName: fullName.trim(),
      email: email.trim(),
      phoneCountryCode,
      phoneNumber: phoneNumber.replace(/\D/g, ''),
      attendeeNames: Object.keys(cleanedAttendees).length > 0 ? cleanedAttendees : null,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-white/10 bg-midnight-900/90 p-6 space-y-5 shadow-xl"
    >
      <div>
        <span className="text-xs font-semibold uppercase tracking-wider text-purple-300">
          Step 2 of 4
        </span>
        <h2 className="mt-1 text-xl font-bold text-white">Customer &amp; Ticket Holder Details</h2>
        <p className="mt-1 text-xs text-slate-400">
          Your seats remain safely locked while you complete your details.
        </p>
      </div>

      {serverError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {serverError}
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label htmlFor="customer-full-name" className="block text-xs font-semibold text-slate-200 mb-1.5">
            Full Name <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              id="customer-full-name"
              type="text"
              autoComplete="name"
              placeholder="e.g. Aarav Mehta"
              value={fullName}
              disabled={disabled}
              onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-midnight-950/80 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 disabled:opacity-50"
            />
          </div>
          {showErr('fullName') && (
            <p className="mt-1 text-xs text-rose-300">{errors.fullName}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer-email" className="block text-xs font-semibold text-slate-200 mb-1.5">
            Email Address <span className="text-rose-400">*</span>
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              id="customer-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="e.g. aarav@example.com"
              value={email}
              disabled={disabled}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-midnight-950/80 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 disabled:opacity-50"
            />
          </div>
          {showErr('email') && (
            <p className="mt-1 text-xs text-rose-300">{errors.email}</p>
          )}
        </div>

        <div>
          <label htmlFor="customer-phone" className="block text-xs font-semibold text-slate-200 mb-1.5">
            Mobile Number (for WhatsApp &amp; Pass) <span className="text-rose-400">*</span>
          </label>
          <div className="flex gap-2">
            <select
              aria-label="Country code"
              value={phoneCountryCode}
              disabled={disabled}
              onChange={(e) => setPhoneCountryCode(e.target.value)}
              className="w-32 shrink-0 rounded-xl border border-white/15 bg-midnight-950/80 px-3 py-2.5 text-sm text-white focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code} className="bg-midnight-900">
                  {c.label}
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                id="customer-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="e.g. 9876543210"
                value={phoneNumber}
                disabled={disabled}
                onBlur={() => setTouched((t) => ({ ...t, phoneNumber: true }))}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-midnight-950/80 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/30 disabled:opacity-50"
              />
            </div>
          </div>
          {showErr('phoneNumber') && (
            <p className="mt-1 text-xs text-rose-300">{errors.phoneNumber}</p>
          )}
        </div>

        {seats.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-midnight-800/50">
            <button
              type="button"
              onClick={() => setShowAttendees((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-slate-200 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-400" />
                <span>Optional: Assign Individual Attendee Names ({seats.length} seats)</span>
              </span>
              {showAttendees ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showAttendees && (
              <div className="border-t border-white/10 p-4 space-y-3">
                {seats.map((seat) => (
                  <div key={seat.seatId} className="flex items-center gap-3">
                    <span className="w-16 shrink-0 rounded-lg border border-purple-500/30 bg-purple-500/15 py-1.5 text-center font-mono text-xs font-bold text-purple-200">
                      {seat.seatNumber}
                    </span>
                    <input
                      type="text"
                      placeholder={`Attendee for ${seat.seatNumber} (optional)`}
                      value={attendeeNames[seat.seatId] || ''}
                      disabled={disabled}
                      onChange={(e) =>
                        setAttendeeNames((prev) => ({
                          ...prev,
                          [seat.seatId]: e.target.value,
                        }))
                      }
                      className="flex-1 rounded-xl border border-white/15 bg-midnight-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || disabled}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-purple-600/25 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 transition"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Saving Details…</span>
          </>
        ) : (
          <>
            <span>Continue to Payment</span>
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
    </form>
  );
}
