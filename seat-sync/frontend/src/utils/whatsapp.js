import { formatEventDate, formatEventTime, formatINR } from '../services/api';

export function buildWhatsAppConfirmationMessage(booking) {
  const customerName = booking.customer?.fullName || 'Guest';
  const eventDate = formatEventDate(booking.eventDate);
  const eventTime = formatEventTime(booking.eventDate);
  const venue = booking.venue || 'Starlight Dome Arena, Bengaluru';
  const seats = (booking.seats || []).map((s) => s.seatNumber).join(', ');
  const categories = [...new Set((booking.seats || []).map((s) => s.section))].join(', ');
  const amount = formatINR(booking.totalAmountInPaise);

  return [
    '🎉 *Booking Confirmed — SeatSync*',
    '',
    `Hello ${customerName},`,
    '',
    'Your concert ticket booking has been successfully confirmed!',
    '',
    `🎵 Event: ${booking.eventName}`,
    `📅 Date: ${eventDate}`,
    `⏰ Time: ${eventTime}`,
    `📍 Venue: ${venue}`,
    `🎟️ Seats: ${seats}`,
    `💎 Category: ${categories}`,
    `🔖 Booking Reference: ${booking.bookingReference}`,
    `💰 Total Paid: ${amount}`,
    '✅ Payment: Successful (Simulated)',
    '',
    'Thank you for choosing SeatSync.',
    '',
    'Your Seat. Your Moment.',
    '',
    'This is a demonstration booking and is not valid for real event admission.',
  ].join('\n');
}

export function buildWhatsAppShareUrl(booking, { targetCustomer = true } = {}) {
  const message = buildWhatsAppConfirmationMessage(booking);
  const encoded = encodeURIComponent(message);

  if (targetCustomer && booking.customer?.phoneNormalized) {
    const waDigits = booking.customer.phoneNormalized.replace(/[^\d]/g, '');
    if (waDigits.length >= 7) {
      return `https://wa.me/${waDigits}?text=${encoded}`;
    }
  }

  return `https://wa.me/?text=${encoded}`;
}
