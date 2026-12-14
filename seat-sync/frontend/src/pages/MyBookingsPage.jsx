import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  Ticket,
  RefreshCw,
  AlertCircle,
  Printer,
  Download,
  MessageCircle,
  Copy,
  Eye,
  Search,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  downloadTicketPdfBlob,
  formatDateTimeIST,
  formatEventDate,
  formatEventTime,
  formatINR,
} from '../services/api';
import { buildWhatsAppShareUrl } from '../utils/whatsapp';
import { PrintableTicket } from '../components/PrintableTicket';

export function MyBookingsPage({
  bookings,
  loading,
  error,
  sessionId,
  onRefresh,
  onBookSeats,
  onToast,
}) {
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [downloadingId, setDownloadingId] = useState(null);

  const filteredBookings = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = bookings.filter((b) => {
      if (!query) return true;
      const refMatch = b.bookingReference?.toLowerCase().includes(query);
      const nameMatch = b.customer?.fullName?.toLowerCase().includes(query);
      const seatMatch = (b.seats || []).some((s) => s.seatNumber.toLowerCase().includes(query));
      return refMatch || nameMatch || seatMatch;
    });

    if (sortBy === 'amount_desc') {
      return [...list].sort((a, b) => b.totalAmountInPaise - a.totalAmountInPaise);
    }
    return list;
  }, [bookings, searchQuery, sortBy]);

  const handleDownloadPdf = async (booking) => {
    if (downloadingId) return;
    setDownloadingId(booking.id);
    try {
      const blob = await downloadTicketPdfBlob(booking.id, sessionId);
      const fileName = `SeatSync-Ticket-${booking.bookingReference}.pdf`;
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
      setDownloadingId(null);
    }
  };

  const handleShareWhatsApp = (booking) => {
    const url = buildWhatsAppShareUrl(booking, { targetCustomer: true });
    const popup = window.open(url, '_blank', 'noopener,noreferrer');
    if (!popup) {
      onToast?.('Popup blocked — please allow popups to open WhatsApp.', 'error');
    } else {
      onToast?.('Opened WhatsApp confirmation draft.', 'info');
    }
  };

  const handleCopyRef = async (ref) => {
    try {
      await navigator.clipboard.writeText(ref);
      onToast?.(`Copied ${ref}`, 'success');
    } catch {
      onToast?.('Could not copy reference.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">My Bookings</h1>
          <p className="text-xs text-slate-400">
            Session-isolated bookings persisted in SQLite. Download PDFs or share passes anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-midnight-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-midnight-800 transition"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search & Sort Controls */}
      {bookings.length > 0 && (
        <div className="no-print flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              placeholder="Search by booking reference (e.g. SS-...), name, or seat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-midnight-900 pl-10 pr-4 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
            />
          </div>
          <select
            aria-label="Sort bookings"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-white/10 bg-midnight-900 px-3.5 py-2 text-xs sm:text-sm text-slate-200 focus:border-purple-400 focus:outline-none"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="amount_desc">Sort: Highest Amount</option>
          </select>
        </div>
      )}

      {error && (
        <div className="no-print flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertCircle className="h-5 w-5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {selectedTicket && (
        <div className="space-y-3">
          <div className="no-print flex justify-between items-center">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
              Digital Admission Pass Preview
            </span>
            <button
              type="button"
              onClick={() => setSelectedTicket(null)}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:text-white"
            >
              Close Preview
            </button>
          </div>
          <PrintableTicket
            booking={selectedTicket}
            onDownloadPdf={() => handleDownloadPdf(selectedTicket)}
            downloadingPdf={downloadingId === selectedTicket.id}
            onShareWhatsApp={() => handleShareWhatsApp(selectedTicket)}
          />
        </div>
      )}

      {loading && bookings.length === 0 ? (
        <div className="space-y-3">
          <div className="h-32 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70" />
          <div className="h-32 animate-pulse rounded-2xl border border-white/10 bg-midnight-900/70" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="no-print rounded-3xl border border-white/10 bg-midnight-900/75 p-12 text-center">
          <CalendarCheck className="mx-auto h-12 w-12 text-slate-500" />
          <h2 className="mt-4 text-lg font-bold text-white">No confirmed bookings in this session</h2>
          <p className="mt-1 text-sm text-slate-400 max-w-md mx-auto">
            Select seats for Neon Nights Music Festival and complete checkout to receive your
            downloadable PDF pass and WhatsApp confirmation.
          </p>
          <button
            type="button"
            onClick={onBookSeats}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:from-purple-500 hover:to-indigo-500 transition"
          >
            <Ticket className="h-4 w-4" />
            <span>Browse Available Seats</span>
          </button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="no-print rounded-2xl border border-white/10 bg-midnight-900/70 p-8 text-center text-sm text-slate-400">
          No bookings match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="no-print space-y-4">
          {filteredBookings.map((booking) => (
            <article
              key={booking.id}
              className="overflow-hidden rounded-2xl border border-white/10 bg-midnight-900/90 shadow-lg transition hover:border-purple-500/35"
            >
              <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4">
                  {/* Branded Concert Artwork Tile */}
                  <div className="hidden sm:flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600/35 to-indigo-600/35 border border-purple-400/30">
                    <Sparkles className="h-6 w-6 text-purple-200" />
                    <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-purple-200">
                      VIP/LIVE
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-purple-300">
                        {booking.bookingReference}
                      </span>
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        {booking.status}
                      </span>
                      <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200">
                        {booking.paymentStatus} (Simulated)
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-white">{booking.eventName}</h3>
                    <p className="text-xs text-slate-300">
                      Pass Holder:{' '}
                      <strong className="text-white">
                        {booking.customer?.fullName || 'Guest Attendee'}
                      </strong>{' '}
                      • Event: {formatEventDate(booking.eventDate)} ({formatEventTime(booking.eventDate)})
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Booked on {formatDateTimeIST(booking.createdAtUtc)} •{' '}
                      {booking.seats.length} Ticket{booking.seats.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <span className="block text-xs text-slate-400">Amount Paid</span>
                  <span className="font-mono text-xl font-extrabold text-emerald-300">
                    {formatINR(booking.totalAmountInPaise)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-midnight-950/45 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-slate-400 mr-1">Seats:</span>
                  {booking.seats.map((seat) => (
                    <span
                      key={seat.seatId}
                      className="rounded-md border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-purple-200"
                    >
                      {seat.seatNumber}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedTicket(booking)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Ticket</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingId === booking.id}
                    onClick={() => handleDownloadPdf(booking)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600/80 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-600 disabled:opacity-50 transition"
                  >
                    {downloadingId === booking.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Download PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp(booking)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/85 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 transition"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicket(booking);
                      setTimeout(() => window.print(), 100);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition"
                    title="Print ticket"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyRef(booking.bookingReference)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition"
                    title="Copy booking reference"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
