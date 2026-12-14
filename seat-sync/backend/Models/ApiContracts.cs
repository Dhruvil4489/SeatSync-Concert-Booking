namespace SeatSync.Api.Models;

public sealed record CreateReservationRequest(
    string? EventId,
    List<string>? SeatIds
);

public sealed record PayReservationRequest(
    string? IdempotencyKey,
    string? PaymentMethod = "Simulated UPI / Instant Pay",
    bool SimulateFailure = false
);

public sealed record ApiErrorResponse(
    string Error,
    string Code,
    object? Details = null
);
