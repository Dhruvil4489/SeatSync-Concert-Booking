import {
  Printer,
  Sparkles,
  Download,
  MessageCircle,
  Loader2,
  MapPin,
  Calendar,
  ShieldAlert,
} from 'lucide-react';
import { formatDateTimeIST, formatEventDate, formatEventTime, formatINR } from '../services/api';

export function PrintableTicket({
  booking,
  onDownloadPdf,
  downloadingPdf = false,
  onShareWhatsApp,
}) {
  const customerName = booking.customer?.fullName || 'Guest Attendee';
  const maskedPhone = booking.customer?.maskedPhone || 'Not provided';

  return (
    <div className="print-ticket overflow-hidden rounded-3xl border border-purple-500/35 bg-midnight-900/95 shadow-2xl">
      {/* Branded Ticket Header Banner */}
      <div className="border-b border-white/10 bg-gradient-to-r from-midnight-950 via-purple-950/60 to-indigo-950/60 px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/40 bg-purple-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-purple-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>SeatSync • Digital Admission Pass</span>
            </div>
            <h3 className="pt-1 text-2xl font-extrabold text-white">{booking.eventName}</h3>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-purple-400" />
                {formatEventDate(booking.eventDate)} • {formatEventTime(booking.eventDate)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                {booking.venue}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-right">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
              Booking Reference
            </span>
            <span className="font-mono text-lg font-extrabold text-emerald-300">
              {booking.bookingReference}
            </span>
          </div>
        </div>
      </div>

      {/* Main Ticket Body */}
      <div className="p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex-1 space-y-5">
            {/* Pass Holder & Payment Grid */}
            <div className="grid grid-cols-2 gap-4 rounded-2xl border border-white/10 bg-midnight-950/60 p-4 sm:grid-cols-4">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Pass Holder
                </span>
                <span className="mt-0.5 block text-sm font-bold text-white break-words">
                  {customerName}
                </span>
                <span className="block text-[11px] font-mono text-slate-400">{maskedPhone}</span>
              </div>

              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Tickets
                </span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-white">
                  {booking.seats.length} Seat{booking.seats.length === 1 ? '' : 's'}
                </span>
                <span className="block text-[11px] text-slate-400">
                  {[...new Set(booking.seats.map((s) => s.section))].join(', ')}
                </span>
              </div>

              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Total Paid
                </span>
                <span className="mt-0.5 block font-mono text-sm font-bold text-emerald-300">
                  {formatINR(booking.totalAmountInPaise)}
                </span>
                <span className="block text-[11px] text-emerald-200/80">
                  {booking.paymentStatus} (Simulated)
                </span>
              </div>

              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                  Booked On
                </span>
                <span className="mt-0.5 block text-xs font-medium text-slate-200">
                  {formatDateTimeIST(booking.createdAtUtc)}
                </span>
              </div>
            </div>

            {/* Individual Confirmed Seat Passes */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                Individual Seat Passes
              </h4>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {booking.seats.map((seat) => {
                  const ticketRef =
                    seat.ticketReference || `${booking.bookingReference}-${seat.seatNumber}`;
                  return (
                    <div
                      key={seat.seatId}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-midnight-800/75 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-extrabold text-white">
                            Seat {seat.seatNumber}
                          </span>
                          <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                            {seat.section} • Row {seat.rowNumber}
                          </span>
                        </div>
                        <span className="block truncate text-[11px] text-slate-400">
                          {seat.attendeeName || customerName} •{' '}
                          <span className="font-mono text-purple-300">{ticketRef}</span>
                        </span>
                      </div>
                      <span className="ml-2 shrink-0 font-mono text-xs font-bold text-slate-200">
                        {formatINR(seat.priceInPaise)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Genuine Scannable QRCoder SVG */}
          <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-white p-3.5 shrink-0 self-center lg:self-start shadow-lg">
            {booking.qrCodeSvg ? (
              <div
                className="h-32 w-32 [&>svg]:h-full [&>svg]:w-full"
                role="img"
                aria-label={`Scannable QR code for booking reference ${booking.bookingReference}`}
                dangerouslySetInnerHTML={{ __html: booking.qrCodeSvg }}
              />
            ) : (
              <div className="flex h-32 w-32 items-center justify-center bg-slate-100 text-xs text-slate-500">
                QR Unavailable
              </div>
            )}
            <span className="mt-2 font-mono text-[11px] font-bold text-slate-800">
              {booking.bookingReference}
            </span>
            <span className="text-[9px] text-slate-500">Scan reference only</span>
          </div>
        </div>

        {/* Instructions & Disclaimer */}
        <div className="mt-5 rounded-xl border border-white/10 bg-midnight-950/60 p-3.5 text-xs text-slate-400 space-y-1">
          <p>
            <strong className="text-slate-200">Entry Instructions:</strong> Gates open at 6:00 PM IST.
            Present your SeatSync digital pass and valid photo ID at Starlight Dome Arena.
          </p>
          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400/80 shrink-0" />
            <span>
              Demo pass only — QR encodes non-sensitive booking reference ({booking.bookingReference})
              and is not valid for real venue admission.
            </span>
          </p>
        </div>

        {/* Action Strip */}
        <div className="no-print mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
          {onDownloadPdf && (
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-purple-600/25 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 transition"
            >
              {downloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Download Ticket</span>
            </button>
          )}

          {onShareWhatsApp && (
            <button
              type="button"
              onClick={onShareWhatsApp}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-emerald-600/20 hover:bg-emerald-500 transition"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>Share on WhatsApp</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Ticket</span>
          </button>
        </div>
      </div>
    </div>
  );
}
