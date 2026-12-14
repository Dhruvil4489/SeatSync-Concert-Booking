import { useState } from 'react';
import {
  CheckCircle2,
  CalendarCheck,
  Ticket,
  Download,
  MessageCircle,
  Printer,
  Copy,
  Share2,
  Loader2,
} from 'lucide-react';
import {
  downloadTicketPdfBlob,
  formatDateTimeIST,
  formatINR,
} from '../services/api';
import { buildWhatsAppConfirmationMessage, buildWhatsAppShareUrl } from '../utils/whatsapp';
import { PrintableTicket } from '../components/PrintableTicket';
import { CheckoutStepper } from '../components/CheckoutStepper';

export function ConfirmationPage({
  paymentResult,
  sessionId,
  onViewBookings,
  onBookMore,
  onToast,
}) {
  const booking = paymentResult?.booking;
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  if (!booking) {
    return null;
  }

  const customerName = booking.customer?.fullName || 'Music Fan';
  const fileName = `SeatSync-Ticket-${booking.bookingReference}.pdf`;

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const blob = await downloadTicketPdfBlob(booking.id, sessionId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast?.(`Downloaded ${fileName}`, 'success');
    } catch (err) {
      onToast?.(err.message || 'Unable to download PDF ticket.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleShareWhatsApp = (targetCustomer = true) => {
    const waUrl = buildWhatsAppShareUrl(booking, { targetCustomer });
    const popup = window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      handleCopyDetails();
      onToast?.('Popup blocked — booking details copied so you can paste in WhatsApp.', 'info');
    } else {
      onToast?.('Opened WhatsApp draft for you to review and send.', 'info');
    }
  };

  const handleNativeSharePdf = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) return;
    try {
      const blob = await downloadTicketPdfBlob(booking.id, sessionId);
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `SeatSync Ticket • ${booking.bookingReference}`,
          text: buildWhatsAppConfirmationMessage(booking),
          files: [file],
        });
        return;
      }
    } catch {
      // Fall back to regular PDF download if native share is unavailable or cancelled
    }
    handleDownloadPdf();
  };

  const handleCopyRef = async () => {
    try {
      await navigator.clipboard.writeText(booking.bookingReference);
      onToast?.(`Copied booking reference ${booking.bookingReference}`, 'success');
    } catch {
      onToast?.('Unable to copy to clipboard.', 'error');
    }
  };

  const handleCopyDetails = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppConfirmationMessage(booking));
      onToast?.('Copied full booking confirmation details.', 'success');
    } catch {
      onToast?.('Unable to copy booking details.', 'error');
    }
  };

  const supportsNativeFileShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <CheckoutStepper activeStep={4} />

      {/* Celebration Banner */}
      <div className="no-print relative overflow-hidden rounded-3xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/15 via-midnight-900 to-purple-950/40 p-6 sm:p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-400/40 shadow-lg shadow-emerald-500/20">
          <CheckCircle2 className="h-8 w-8 text-emerald-400" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-white sm:text-4xl">
          You&apos;re Going to the Concert!
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-200">
          Congratulations, <strong className="text-white">{customerName}</strong> — your seats for{' '}
          <strong className="text-purple-200">{booking.eventName}</strong> are permanently confirmed.
        </p>

        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-white/10 bg-midnight-950/70 px-4 py-2 text-xs">
          <span className="text-slate-400">Booking Reference:</span>
          <span className="font-mono text-sm font-bold text-emerald-300">
            {booking.bookingReference}
          </span>
          <button
            type="button"
            onClick={handleCopyRef}
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-white/20"
          >
            <Copy className="h-3 w-3" />
            <span>Copy</span>
          </button>
        </div>
      </div>

      {/* Primary Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          disabled={downloadingPdf}
          onClick={handleDownloadPdf}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-purple-600/30 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 transition"
        >
          {downloadingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span>Download Ticket</span>
        </button>

        <button
          type="button"
          onClick={() => handleShareWhatsApp(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-500 transition"
        >
          <MessageCircle className="h-4 w-4" />
          <span>Share on WhatsApp</span>
        </button>

        {supportsNativeFileShare && (
          <button
            type="button"
            onClick={handleNativeSharePdf}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-midnight-900 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-midnight-800 transition"
          >
            <Share2 className="h-4 w-4" />
            <span>Share PDF File</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
        >
          <Printer className="h-4 w-4" />
          <span>Print Ticket</span>
        </button>

        <button
          type="button"
          onClick={handleCopyDetails}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-white/10 transition"
        >
          <Copy className="h-4 w-4" />
          <span>Copy Details</span>
        </button>
      </div>

      {/* Digital Admission Pass */}
      <PrintableTicket
        booking={booking}
        onDownloadPdf={handleDownloadPdf}
        downloadingPdf={downloadingPdf}
        onShareWhatsApp={() => handleShareWhatsApp(true)}
      />

      {/* Payment & Metadata Details */}
      <div className="no-print grid gap-4 rounded-2xl border border-white/10 bg-midnight-900/80 p-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <span className="block text-xs text-slate-400">Booking ID</span>
          <span className="font-mono text-xs font-semibold text-slate-200">{booking.id}</span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Payment Method</span>
          <span className="font-semibold text-slate-200">
            {booking.paymentMethod || 'Simulated Checkout'}
          </span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Amount Paid</span>
          <span className="font-mono font-bold text-emerald-300">
            {formatINR(booking.totalAmountInPaise)}
          </span>
        </div>
        <div>
          <span className="block text-xs text-slate-400">Confirmed At</span>
          <span className="text-xs text-slate-200">{formatDateTimeIST(booking.createdAtUtc)}</span>
        </div>
      </div>

      <p className="no-print text-center text-[11px] text-slate-500">
        WhatsApp sharing opens a pre-filled draft in WhatsApp Web/App for your review—SeatSync never
        auto-sends messages without your action. To attach the PDF ticket in WhatsApp, click{' '}
        <strong>Download Ticket</strong> and attach the downloaded PDF.
      </p>

      <div className="no-print flex flex-wrap justify-center gap-3 pt-1">
        <button
          type="button"
          onClick={onViewBookings}
          className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/15 transition"
        >
          <CalendarCheck className="h-4 w-4" />
          <span>View My Bookings</span>
        </button>

        <button
          type="button"
          onClick={onBookMore}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-midnight-900 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-midnight-800 transition"
        >
          <Ticket className="h-4 w-4" />
          <span>Back to Homepage</span>
        </button>
      </div>
    </div>
  );
}
