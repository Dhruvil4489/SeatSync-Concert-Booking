namespace SeatSync.Api.Models;

public sealed record CreateReservationRequest(
    string? EventId,
    List<string>? SeatIds
);

public sealed record CustomerDetailsInput(
    string? FullName,
    string? Email,
    string? PhoneCountryCode = "+91",
    string? PhoneNumber = null,
    Dictionary<string, string>? AttendeeNames = null
);

public sealed record PayReservationRequest(
    string? IdempotencyKey,
    string? PaymentMethod = "Simulated UPI Instant Pay",
    bool SimulateFailure = false,
    CustomerDetailsInput? Customer = null
);

public sealed record ApiErrorResponse(
    string Error,
    string Code,
    object? Details = null
);
