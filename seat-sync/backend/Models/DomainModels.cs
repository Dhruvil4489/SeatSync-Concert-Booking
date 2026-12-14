namespace SeatSync.Api.Models;

public sealed record EventDto(
    string Id,
    string Name,
    string Venue,
    string EventDate,
    string Description,
    long StartingPriceInPaise,
    int TotalSeats,
    int AvailableSeats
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

public sealed record ReservationSeatDto(
    string SeatId,
    string SeatNumber,
    string RowNumber,
    string Section,
    long PriceInPaise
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
    List<ReservationSeatDto> Seats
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
    List<ReservationSeatDto> Seats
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
    string ServerTimeUtc
);
