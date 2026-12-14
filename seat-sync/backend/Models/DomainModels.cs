namespace SeatSync.Api.Models;

public sealed record EventDto(
    string Id,
    string Name,
    string Venue,
    string EventDate,
    string Description,
    long StartingPriceInPaise,
    int TotalSeats,
    int AvailableSeats,
    string City = "Bengaluru",
    string Artists = "Aether Pulse • Kairo & The Neon Ensemble • DJ Zara Voss",
    string GatesOpenTime = "6:00 PM IST",
    string EventTimeLabel = "7:30 PM IST"
);

public sealed record SeatDto(
    string Id,
    string EventId,
    string SeatNumber,
    string RowNumber,
    string Section,
    long PriceInPaise,
    string Status,
    bool HeldByCurrentUser
);

public sealed record SeatsResponseDto(
    EventDto Event,
    string ServerTimeUtc,
    List<SeatDto> Seats
);

public sealed record CustomerDetailsDto(
    string FullName,
    string Email,
    string PhoneCountryCode,
    string PhoneNumber,
    string PhoneNormalized,
    string MaskedPhone
);

public sealed record ReservationSeatDto(
    string SeatId,
    string SeatNumber,
    string RowNumber,
    string Section,
    long PriceInPaise,
    string? TicketReference = null,
    string? AttendeeName = null
);

public sealed record ReservationDto(
    string Id,
    string EventId,
    string EventName,
    string Venue,
    string EventDate,
    string Status,
    string CreatedAtUtc,
    string ExpiresAtUtc,
    string ServerTimeUtc,
    long TotalAmountInPaise,
    List<ReservationSeatDto> Seats,
    CustomerDetailsDto? Customer = null
);

public sealed record BookingDto(
    string Id,
    string BookingReference,
    string ReservationId,
    string EventId,
    string EventName,
    string Venue,
    string EventDate,
    long TotalAmountInPaise,
    string Status,
    string PaymentStatus,
    string CreatedAtUtc,
    List<ReservationSeatDto> Seats,
    CustomerDetailsDto? Customer = null,
    string? PaymentMethod = null,
    string? QrCodeSvg = null,
    string City = "Bengaluru"
);

public sealed record PaymentResultDto(
    string PaymentId,
    string BookingId,
    string BookingReference,
    string ReservationId,
    long AmountInPaise,
    string Status,
    string CreatedAtUtc,
    bool IdempotentReplay,
    BookingDto Booking
);

public sealed record SystemStatusDto(
    int AvailableSeats,
    int HeldSeats,
    int SoldSeats,
    int ActiveReservations,
    int ExpiredReservations,
    int ConfirmedBookings,
    string ServerTimeUtc,
    int TotalSeats = 0,
    int SuccessfulPayments = 0,
    string DatabaseStatus = "connected",
    string BackendStatus = "healthy"
);
