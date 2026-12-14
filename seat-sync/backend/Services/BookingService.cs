using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Options;
using SeatSync.Api.Data;
using SeatSync.Api.Models;

namespace SeatSync.Api.Services;

public sealed record ServiceResult<T>(
    bool IsSuccess,
    int StatusCode,
    T? Value = default,
    ApiErrorResponse? Error = null
)
{
    public static ServiceResult<T> Ok(T value, int statusCode = StatusCodes.Status200OK) =>
        new(true, statusCode, value, null);

    public static ServiceResult<T> Fail(int statusCode, string message, string code, object? details = null) =>
        new(false, statusCode, default, new ApiErrorResponse(message, code, details));
}

public sealed record TicketPdfResult(string BookingReference, byte[] PdfBytes);

public sealed class BookingService
{
    private const string UtcFormat = "yyyy-MM-ddTHH:mm:ss.fffZ";
    private readonly SqliteDbContext _db;
    private readonly ReservationOptions _options;
    private readonly TicketDocumentService _ticketDocs;
    private readonly ILogger<BookingService> _logger;

    public BookingService(
        SqliteDbContext db,
        IOptions<ReservationOptions> options,
        TicketDocumentService ticketDocs,
        ILogger<BookingService> logger)
    {
        _db = db;
        _options = options.Value;
        _ticketDocs = ticketDocs;
        _logger = logger;
    }

    public static string FormatUtc(DateTimeOffset dt) =>
        dt.ToUniversalTime().ToString(UtcFormat, CultureInfo.InvariantCulture);

    public static bool IsValidSessionId(string? sessionId)
    {
        if (string.IsNullOrWhiteSpace(sessionId) || sessionId.Length < 8 || sessionId.Length > 128)
        {
            return false;
        }

        foreach (char c in sessionId)
        {
            if (!(char.IsLetterOrDigit(c) || c == '-' || c == '_'))
            {
                return false;
            }
        }
        return true;
    }

    public async Task<List<EventDto>> GetEventsAsync(CancellationToken ct = default)
    {
        // Ensure overdue reservations are released before reporting seat counts.
        await ExpireOverdueReservationsAsync(ct);

        await using var conn = await _db.OpenConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT
                e.Id,
                e.Name,
                e.Venue,
                e.EventDate,
                e.Description,
                COALESCE(MIN(s.PriceInPaise), 0) AS StartingPriceInPaise,
                COUNT(s.Id) AS TotalSeats,
                COALESCE(SUM(CASE WHEN s.Status = 'AVAILABLE' THEN 1 ELSE 0 END), 0) AS AvailableSeats
            FROM Events e
            LEFT JOIN Seats s ON s.EventId = e.Id
            GROUP BY e.Id, e.Name, e.Venue, e.EventDate, e.Description
            ORDER BY e.EventDate ASC;
            """;

        var list = new List<EventDto>();
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            list.Add(new EventDto(
                Id: reader.GetString(0),
                Name: reader.GetString(1),
                Venue: reader.GetString(2),
                EventDate: reader.GetString(3),
                Description: reader.GetString(4),
                StartingPriceInPaise: reader.GetInt64(5),
                TotalSeats: reader.GetInt32(6),
                AvailableSeats: reader.GetInt32(7)
            ));
        }

        return list;
    }

    public async Task<ServiceResult<SeatsResponseDto>> GetEventSeatsAsync(
        string eventId,
        string? sessionId,
        CancellationToken ct = default)
    {
        // Opportunistic expiration ensures availability is fresh even between background sweeps.
        await ExpireOverdueReservationsAsync(ct);

        var nowUtc = FormatUtc(DateTimeOffset.UtcNow);
        await using var conn = await _db.OpenConnectionAsync(ct);

        EventDto? ev = null;
        await using (var evCmd = conn.CreateCommand())
        {
            evCmd.CommandText = """
                SELECT
                    e.Id,
                    e.Name,
                    e.Venue,
                    e.EventDate,
                    e.Description,
                    COALESCE(MIN(s.PriceInPaise), 0) AS StartingPriceInPaise,
                    COUNT(s.Id) AS TotalSeats,
                    COALESCE(SUM(CASE WHEN s.Status = 'AVAILABLE' THEN 1 ELSE 0 END), 0) AS AvailableSeats
                FROM Events e
                LEFT JOIN Seats s ON s.EventId = e.Id
                WHERE e.Id = @eventId
                GROUP BY e.Id, e.Name, e.Venue, e.EventDate, e.Description;
                """;
            evCmd.Parameters.AddWithValue("@eventId", eventId);

            await using var reader = await evCmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                ev = new EventDto(
                    Id: reader.GetString(0),
                    Name: reader.GetString(1),
                    Venue: reader.GetString(2),
                    EventDate: reader.GetString(3),
                    Description: reader.GetString(4),
                    StartingPriceInPaise: reader.GetInt64(5),
                    TotalSeats: reader.GetInt32(6),
                    AvailableSeats: reader.GetInt32(7)
                );
            }
        }

        if (ev is null)
        {
            return ServiceResult<SeatsResponseDto>.Fail(
                StatusCodes.Status404NotFound,
                "Concert event not found.",
                "EVENT_NOT_FOUND");
        }

        var seats = new List<SeatDto>();
        await using (var seatCmd = conn.CreateCommand())
        {
            seatCmd.CommandText = """
                SELECT
                    s.Id,
                    s.EventId,
                    s.SeatNumber,
                    s.RowNumber,
                    s.Section,
                    s.PriceInPaise,
                    s.Status,
                    CASE
                        WHEN s.Status = 'HELD' AND r.SessionId = @sessionId AND r.Status = 'ACTIVE' THEN 1
                        ELSE 0
                    END AS HeldByCurrentUser
                FROM Seats s
                LEFT JOIN Reservations r ON r.Id = s.HoldId
                WHERE s.EventId = @eventId
                ORDER BY s.RowNumber ASC, CAST(SUBSTR(s.SeatNumber, 2) AS INTEGER) ASC;
                """;
            seatCmd.Parameters.AddWithValue("@eventId", eventId);
            seatCmd.Parameters.AddWithValue("@sessionId", sessionId ?? string.Empty);

            await using var reader = await seatCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                seats.Add(new SeatDto(
                    Id: reader.GetString(0),
                    EventId: reader.GetString(1),
                    SeatNumber: reader.GetString(2),
                    RowNumber: reader.GetString(3),
                    Section: reader.GetString(4),
                    PriceInPaise: reader.GetInt64(5),
                    Status: reader.GetString(6),
                    HeldByCurrentUser: reader.GetInt32(7) == 1
                ));
            }
        }

        return ServiceResult<SeatsResponseDto>.Ok(new SeatsResponseDto(ev, nowUtc, seats));
    }

    public async Task<ServiceResult<ReservationDto>> CreateReservationAsync(
        string sessionId,
        CreateReservationRequest request,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        if (string.IsNullOrWhiteSpace(request.EventId))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "EventId is required.",
                "INVALID_EVENT_ID");
        }

        if (request.SeatIds is null || request.SeatIds.Count == 0)
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "Select at least one seat to reserve.",
                "EMPTY_SEAT_SELECTION");
        }

        if (request.SeatIds.Count > _options.MaxSeatsPerReservation)
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                $"You can reserve at most {_options.MaxSeatsPerReservation} seats per booking.",
                "SEAT_LIMIT_EXCEEDED");
        }

        if (request.SeatIds.Any(string.IsNullOrWhiteSpace))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "Seat IDs cannot be empty.",
                "INVALID_SEAT_ID");
        }

        var normalizedSeatIds = request.SeatIds.Select(s => s.Trim()).ToList();
        var distinctSeatIds = normalizedSeatIds.Distinct(StringComparer.Ordinal).ToList();
        if (distinctSeatIds.Count != normalizedSeatIds.Count)
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "Duplicate seat IDs are not allowed in a single reservation.",
                "DUPLICATE_SEAT_IDS");
        }

        return await SqliteDbContext.ExecuteWriteWithRetryAsync(async innerCt =>
        {
            await using var conn = await _db.OpenConnectionAsync(innerCt);
            return await SqliteDbContext.ExecuteImmediateTransactionAsync(conn, async () =>
            {
                var now = DateTimeOffset.UtcNow;
                var nowUtc = FormatUtc(now);
                var expiresAtUtc = FormatUtc(now.AddSeconds(_options.HoldDurationSeconds));

                await EnsureSessionExistsAsync(conn, sessionId, nowUtc, innerCt);

                string? eventName = null;
                string? venue = null;
                string? eventDate = null;
                await using (var evCmd = conn.CreateCommand())
                {
                    evCmd.CommandText = "SELECT Name, Venue, EventDate FROM Events WHERE Id = @eventId;";
                    evCmd.Parameters.AddWithValue("@eventId", request.EventId);
                    await using var reader = await evCmd.ExecuteReaderAsync(innerCt);
                    if (await reader.ReadAsync(innerCt))
                    {
                        eventName = reader.GetString(0);
                        venue = reader.GetString(1);
                        eventDate = reader.GetString(2);
                    }
                }

                if (eventName is null)
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status404NotFound,
                        "Concert event not found.",
                        "EVENT_NOT_FOUND");
                }

                // Release any overdue holds inside the same write transaction before checking seat availability.
                await ExpireOverdueReservationsInternalAsync(conn, nowUtc, innerCt);

                var seats = new List<(string Id, string EventId, string SeatNumber, string RowNumber, string Section, long PriceInPaise, string Status)>();
                await using (var fetchCmd = conn.CreateCommand())
                {
                    var paramNames = BuildInClauseParameters(fetchCmd, "@seat", distinctSeatIds);
                    fetchCmd.CommandText = $"""
                        SELECT Id, EventId, SeatNumber, RowNumber, Section, PriceInPaise, Status
                        FROM Seats
                        WHERE Id IN ({string.Join(", ", paramNames)});
                        """;

                    await using var reader = await fetchCmd.ExecuteReaderAsync(innerCt);
                    while (await reader.ReadAsync(innerCt))
                    {
                        seats.Add((
                            reader.GetString(0),
                            reader.GetString(1),
                            reader.GetString(2),
                            reader.GetString(3),
                            reader.GetString(4),
                            reader.GetInt64(5),
                            reader.GetString(6)
                        ));
                    }
                }

                if (seats.Count != distinctSeatIds.Count || seats.Any(s => !string.Equals(s.EventId, request.EventId, StringComparison.Ordinal)))
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status400BadRequest,
                        "One or more selected seats do not exist for this event.",
                        "INVALID_SEAT_ID");
                }

                var unavailableSeats = seats
                    .Where(s => !string.Equals(s.Status, "AVAILABLE", StringComparison.Ordinal))
                    .Select(s => s.SeatNumber)
                    .ToList();

                if (unavailableSeats.Count > 0)
                {
                    var label = unavailableSeats.Count == 1
                        ? $"Seat {unavailableSeats[0]} was just reserved by another customer. Please select another available seat."
                        : $"Seats {string.Join(", ", unavailableSeats)} were just reserved by another customer. Please select other available seats.";
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status409Conflict,
                        label,
                        "SEATS_UNAVAILABLE",
                        new { unavailableSeats });
                }

                var totalAmountInPaise = seats.Sum(s => s.PriceInPaise);
                var reservationId = $"res_{Guid.NewGuid():N}"[..20];

                await using (var resCmd = conn.CreateCommand())
                {
                    resCmd.CommandText = """
                        INSERT INTO Reservations (Id, SessionId, EventId, Status, CreatedAt, ExpiresAt, TotalAmountInPaise)
                        VALUES (@id, @sessionId, @eventId, 'ACTIVE', @createdAt, @expiresAt, @total);
                        """;
                    resCmd.Parameters.AddWithValue("@id", reservationId);
                    resCmd.Parameters.AddWithValue("@sessionId", sessionId);
                    resCmd.Parameters.AddWithValue("@eventId", request.EventId);
                    resCmd.Parameters.AddWithValue("@createdAt", nowUtc);
                    resCmd.Parameters.AddWithValue("@expiresAt", expiresAtUtc);
                    resCmd.Parameters.AddWithValue("@total", totalAmountInPaise);
                    await resCmd.ExecuteNonQueryAsync(innerCt);
                }

                await using (var rsCmd = conn.CreateCommand())
                {
                    rsCmd.CommandText = """
                        INSERT INTO ReservationSeats (ReservationId, SeatId, PriceInPaise)
                        VALUES (@resId, @seatId, @price);
                        """;
                    var pRes = rsCmd.Parameters.Add("@resId", SqliteType.Text);
                    var pSeat = rsCmd.Parameters.Add("@seatId", SqliteType.Text);
                    var pPrice = rsCmd.Parameters.Add("@price", SqliteType.Integer);

                    foreach (var seat in seats)
                    {
                        pRes.Value = reservationId;
                        pSeat.Value = seat.Id;
                        pPrice.Value = seat.PriceInPaise;
                        await rsCmd.ExecuteNonQueryAsync(innerCt);
                    }
                }

                int updatedRows;
                await using (var updateCmd = conn.CreateCommand())
                {
                    var paramNames = BuildInClauseParameters(updateCmd, "@useat", distinctSeatIds);
                    updateCmd.CommandText = $"""
                        UPDATE Seats
                        SET Status = 'HELD', HoldId = @holdId
                        WHERE EventId = @eventId
                          AND Status = 'AVAILABLE'
                          AND Id IN ({string.Join(", ", paramNames)});
                        """;
                    updateCmd.Parameters.AddWithValue("@holdId", reservationId);
                    updateCmd.Parameters.AddWithValue("@eventId", request.EventId);
                    updatedRows = await updateCmd.ExecuteNonQueryAsync(innerCt);
                }

                if (updatedRows != distinctSeatIds.Count)
                {
                    throw new InvalidOperationException("Conditional seat update affected fewer rows than expected.");
                }

                var dto = new ReservationDto(
                    Id: reservationId,
                    EventId: request.EventId,
                    EventName: eventName,
                    Venue: venue!,
                    EventDate: eventDate!,
                    Status: "ACTIVE",
                    CreatedAtUtc: nowUtc,
                    ExpiresAtUtc: expiresAtUtc,
                    ServerTimeUtc: nowUtc,
                    TotalAmountInPaise: totalAmountInPaise,
                    Seats: seats
                        .OrderBy(s => s.RowNumber, StringComparer.Ordinal)
                        .ThenBy(s => int.Parse(s.SeatNumber[1..], CultureInfo.InvariantCulture))
                        .Select(s => new ReservationSeatDto(s.Id, s.SeatNumber, s.RowNumber, s.Section, s.PriceInPaise))
                        .ToList()
                );

                return ServiceResult<ReservationDto>.Ok(dto, StatusCodes.Status201Created);
            }, innerCt);
        }, ct);
    }

    public async Task<ServiceResult<ReservationDto>> UpdateReservationCustomerAsync(
        string reservationId,
        string sessionId,
        CustomerDetailsInput input,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        var validation = CustomerValidator.Validate(input);
        if (!validation.IsValid || validation.Normalized is null)
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                validation.Error ?? "Invalid customer details.",
                "INVALID_CUSTOMER_DETAILS");
        }

        var customer = validation.Normalized;
        var attendeeJson = validation.AttendeeNames.Count > 0
            ? JsonSerializer.Serialize(validation.AttendeeNames)
            : null;

        return await SqliteDbContext.ExecuteWriteWithRetryAsync(async innerCt =>
        {
            await using var conn = await _db.OpenConnectionAsync(innerCt);
            return await SqliteDbContext.ExecuteImmediateTransactionAsync(conn, async () =>
            {
                var nowUtc = FormatUtc(DateTimeOffset.UtcNow);
                await ExpireOverdueReservationsInternalAsync(conn, nowUtc, innerCt);

                var loaded = await LoadReservationWithOwnerAsync(conn, reservationId, innerCt);
                if (loaded is null)
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status404NotFound,
                        "Reservation not found.",
                        "RESERVATION_NOT_FOUND");
                }

                if (!string.Equals(loaded.Value.SessionId, sessionId, StringComparison.Ordinal))
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status403Forbidden,
                        "You do not have permission to modify this reservation.",
                        "FORBIDDEN_RESERVATION");
                }

                var current = loaded.Value.Dto;
                if (current.Status == "EXPIRED")
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status410Gone,
                        "Your seat reservation has expired and the seats were released. Please select seats again.",
                        "RESERVATION_EXPIRED");
                }

                if (current.Status != "ACTIVE")
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status409Conflict,
                        $"Reservation cannot be updated in status '{current.Status}'.",
                        "RESERVATION_NOT_ACTIVE");
                }

                await using (var updateCmd = conn.CreateCommand())
                {
                    updateCmd.CommandText = """
                        UPDATE Reservations
                        SET CustomerName = @name,
                            CustomerEmail = @email,
                            CustomerPhoneCountryCode = @code,
                            CustomerPhoneNumber = @phone,
                            CustomerPhoneNormalized = @norm,
                            AttendeeNamesJson = @attendees
                        WHERE Id = @id AND Status = 'ACTIVE';
                        """;
                    updateCmd.Parameters.AddWithValue("@id", reservationId);
                    updateCmd.Parameters.AddWithValue("@name", customer.FullName);
                    updateCmd.Parameters.AddWithValue("@email", customer.Email);
                    updateCmd.Parameters.AddWithValue("@code", customer.PhoneCountryCode);
                    updateCmd.Parameters.AddWithValue("@phone", customer.PhoneNumber);
                    updateCmd.Parameters.AddWithValue("@norm", customer.PhoneNormalized);
                    updateCmd.Parameters.AddWithValue("@attendees", (object?)attendeeJson ?? DBNull.Value);
                    await updateCmd.ExecuteNonQueryAsync(innerCt);
                }

                var reloaded = await LoadReservationWithOwnerAsync(conn, reservationId, innerCt);
                return ServiceResult<ReservationDto>.Ok(reloaded!.Value.Dto);
            }, innerCt);
        }, ct);
    }

    public async Task<ServiceResult<ReservationDto>> GetReservationAsync(
        string reservationId,
        string sessionId,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        await ExpireOverdueReservationsAsync(ct);

        await using var conn = await _db.OpenConnectionAsync(ct);
        var loaded = await LoadReservationWithOwnerAsync(conn, reservationId, ct);
        if (loaded is null)
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status404NotFound,
                "Reservation not found.",
                "RESERVATION_NOT_FOUND");
        }

        if (!string.Equals(loaded.Value.SessionId, sessionId, StringComparison.Ordinal))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status403Forbidden,
                "You do not have permission to access this reservation.",
                "FORBIDDEN_RESERVATION");
        }

        return ServiceResult<ReservationDto>.Ok(loaded.Value.Dto);
    }

    public async Task<ServiceResult<ReservationDto>> CancelReservationAsync(
        string reservationId,
        string sessionId,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<ReservationDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        return await SqliteDbContext.ExecuteWriteWithRetryAsync(async innerCt =>
        {
            await using var conn = await _db.OpenConnectionAsync(innerCt);
            return await SqliteDbContext.ExecuteImmediateTransactionAsync(conn, async () =>
            {
                var nowUtc = FormatUtc(DateTimeOffset.UtcNow);
                await ExpireOverdueReservationsInternalAsync(conn, nowUtc, innerCt);

                var loaded = await LoadReservationWithOwnerAsync(conn, reservationId, innerCt);
                if (loaded is null)
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status404NotFound,
                        "Reservation not found.",
                        "RESERVATION_NOT_FOUND");
                }

                if (!string.Equals(loaded.Value.SessionId, sessionId, StringComparison.Ordinal))
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status403Forbidden,
                        "You do not have permission to cancel this reservation.",
                        "FORBIDDEN_RESERVATION");
                }

                var current = loaded.Value.Dto;
                if (current.Status == "CONFIRMED")
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status409Conflict,
                        "This reservation is already confirmed and paid.",
                        "RESERVATION_CONFIRMED");
                }

                if (current.Status == "EXPIRED")
                {
                    return ServiceResult<ReservationDto>.Fail(
                        StatusCodes.Status410Gone,
                        "This reservation has already expired.",
                        "RESERVATION_EXPIRED");
                }

                if (current.Status == "ACTIVE")
                {
                    await using (var cancelCmd = conn.CreateCommand())
                    {
                        cancelCmd.CommandText = """
                            UPDATE Reservations
                            SET Status = 'CANCELLED'
                            WHERE Id = @id AND Status = 'ACTIVE';
                            """;
                        cancelCmd.Parameters.AddWithValue("@id", reservationId);
                        await cancelCmd.ExecuteNonQueryAsync(innerCt);
                    }

                    await using (var releaseCmd = conn.CreateCommand())
                    {
                        releaseCmd.CommandText = """
                            UPDATE Seats
                            SET Status = 'AVAILABLE', HoldId = NULL
                            WHERE HoldId = @id AND Status = 'HELD';
                            """;
                        releaseCmd.Parameters.AddWithValue("@id", reservationId);
                        await releaseCmd.ExecuteNonQueryAsync(innerCt);
                    }
                }

                var updated = current with { Status = "CANCELLED", ServerTimeUtc = nowUtc };
                return ServiceResult<ReservationDto>.Ok(updated);
            }, innerCt);
        }, ct);
    }

    public async Task<ServiceResult<PaymentResultDto>> ProcessPaymentAsync(
        string reservationId,
        string sessionId,
        PayReservationRequest request,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<PaymentResultDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        if (string.IsNullOrWhiteSpace(request.IdempotencyKey) ||
            request.IdempotencyKey.Trim().Length < 8 ||
            request.IdempotencyKey.Trim().Length > 128)
        {
            return ServiceResult<PaymentResultDto>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid IdempotencyKey (8-128 characters) is required.",
                "INVALID_IDEMPOTENCY_KEY");
        }

        CustomerDetailsDto? validatedRequestCustomer = null;
        Dictionary<string, string>? requestAttendees = null;
        if (request.Customer is not null)
        {
            var customerValidation = CustomerValidator.Validate(request.Customer);
            if (!customerValidation.IsValid || customerValidation.Normalized is null)
            {
                return ServiceResult<PaymentResultDto>.Fail(
                    StatusCodes.Status400BadRequest,
                    customerValidation.Error ?? "Invalid customer details.",
                    "INVALID_CUSTOMER_DETAILS");
            }
            validatedRequestCustomer = customerValidation.Normalized;
            requestAttendees = customerValidation.AttendeeNames;
        }

        var idempotencyKey = request.IdempotencyKey.Trim();
        var requestHash = ComputeRequestHash(sessionId, reservationId, request.SimulateFailure);
        var paymentMethod = string.IsNullOrWhiteSpace(request.PaymentMethod)
            ? "Simulated UPI Instant Pay"
            : request.PaymentMethod.Trim();
        if (paymentMethod.Length > 80)
        {
            paymentMethod = paymentMethod[..80];
        }

        return await SqliteDbContext.ExecuteWriteWithRetryAsync(async innerCt =>
        {
            await using var conn = await _db.OpenConnectionAsync(innerCt);
            return await SqliteDbContext.ExecuteImmediateTransactionAsync(conn, async () =>
            {
                var nowUtc = FormatUtc(DateTimeOffset.UtcNow);

                // 1. Check idempotency record scoped to (SessionId, IdempotencyKey)
                await using (var idemCmd = conn.CreateCommand())
                {
                    idemCmd.CommandText = """
                        SELECT Id, BookingId, ReservationId, RequestHash, AmountInPaise, Status, FailureReason, CreatedAt
                        FROM Payments
                        WHERE SessionId = @sessionId AND IdempotencyKey = @key;
                        """;
                    idemCmd.Parameters.AddWithValue("@sessionId", sessionId);
                    idemCmd.Parameters.AddWithValue("@key", idempotencyKey);

                    await using var reader = await idemCmd.ExecuteReaderAsync(innerCt);
                    if (await reader.ReadAsync(innerCt))
                    {
                        var paymentId = reader.GetString(0);
                        var existingBookingId = reader.IsDBNull(1) ? null : reader.GetString(1);
                        var existingHash = reader.GetString(3);
                        var amount = reader.GetInt64(4);
                        var status = reader.GetString(5);
                        var failureReason = reader.IsDBNull(6) ? null : reader.GetString(6);
                        var createdAt = reader.GetString(7);

                        if (!string.Equals(existingHash, requestHash, StringComparison.Ordinal))
                        {
                            return ServiceResult<PaymentResultDto>.Fail(
                                StatusCodes.Status409Conflict,
                                "Idempotency key was already used with different payment parameters.",
                                "IDEMPOTENCY_KEY_CONFLICT");
                        }

                        if (status == "SUCCEEDED" && existingBookingId is not null)
                        {
                            await reader.CloseAsync();
                            var existingBooking = await LoadBookingByIdAsync(conn, existingBookingId, innerCt);
                            if (existingBooking is null)
                            {
                                throw new InvalidOperationException($"Booking {existingBookingId} missing for succeeded payment {paymentId}.");
                            }

                            return ServiceResult<PaymentResultDto>.Ok(new PaymentResultDto(
                                PaymentId: paymentId,
                                BookingId: existingBooking.Id,
                                BookingReference: existingBooking.BookingReference,
                                ReservationId: reservationId,
                                AmountInPaise: amount,
                                Status: "SUCCEEDED",
                                CreatedAtUtc: createdAt,
                                IdempotentReplay: true,
                                Booking: existingBooking
                            ));
                        }

                        return ServiceResult<PaymentResultDto>.Fail(
                            StatusCodes.Status402PaymentRequired,
                            failureReason ?? "Simulated payment failed.",
                            "PAYMENT_FAILED");
                    }
                }

                // 2. Load reservation & verify ownership
                var loaded = await LoadReservationWithOwnerAsync(conn, reservationId, innerCt);
                if (loaded is null)
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status404NotFound,
                        "Reservation not found.",
                        "RESERVATION_NOT_FOUND");
                }

                if (!string.Equals(loaded.Value.SessionId, sessionId, StringComparison.Ordinal))
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status403Forbidden,
                        "You do not have permission to pay for this reservation.",
                        "FORBIDDEN_RESERVATION");
                }

                // 3. Enforce expiration atomically inside this write transaction so overdue holds are released cleanly.
                await ExpireOverdueReservationsInternalAsync(conn, nowUtc, innerCt);

                loaded = await LoadReservationWithOwnerAsync(conn, reservationId, innerCt);
                var reservation = loaded!.Value.Dto;

                if (reservation.Status == "EXPIRED")
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status410Gone,
                        "Your seat reservation has expired and the seats were released. Please select seats again.",
                        "RESERVATION_EXPIRED");
                }

                if (reservation.Status == "CONFIRMED")
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status409Conflict,
                        "This reservation has already been paid and confirmed.",
                        "RESERVATION_ALREADY_CONFIRMED");
                }

                if (reservation.Status == "CANCELLED")
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status409Conflict,
                        "This reservation was cancelled and cannot be paid.",
                        "RESERVATION_CANCELLED");
                }

                // 4. Verify all seats in this reservation are still HELD by this exact reservation
                int heldSeatCount;
                await using (var verifySeatsCmd = conn.CreateCommand())
                {
                    verifySeatsCmd.CommandText = """
                        SELECT COUNT(1)
                        FROM Seats
                        WHERE HoldId = @resId AND Status = 'HELD';
                        """;
                    verifySeatsCmd.Parameters.AddWithValue("@resId", reservationId);
                    heldSeatCount = Convert.ToInt32(await verifySeatsCmd.ExecuteScalarAsync(innerCt));
                }

                if (heldSeatCount != reservation.Seats.Count || reservation.Seats.Count == 0)
                {
                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status409Conflict,
                        "One or more seats in this reservation are no longer held.",
                        "HOLD_INTEGRITY_CONFLICT");
                }

                // 5. Handle simulated payment failure without selling seats or creating a booking
                if (request.SimulateFailure)
                {
                    var failedPaymentId = $"pay_{Guid.NewGuid():N}"[..20];
                    const string reason = "Simulated payment declined. Your seat hold remains active until expiration.";

                    await using var failPayCmd = conn.CreateCommand();
                    failPayCmd.CommandText = """
                        INSERT INTO Payments (Id, BookingId, ReservationId, SessionId, IdempotencyKey, RequestHash, AmountInPaise, Status, FailureReason, CreatedAt)
                        VALUES (@id, NULL, @resId, @sessionId, @key, @hash, @amount, 'FAILED', @reason, @createdAt);
                        """;
                    failPayCmd.Parameters.AddWithValue("@id", failedPaymentId);
                    failPayCmd.Parameters.AddWithValue("@resId", reservationId);
                    failPayCmd.Parameters.AddWithValue("@sessionId", sessionId);
                    failPayCmd.Parameters.AddWithValue("@key", idempotencyKey);
                    failPayCmd.Parameters.AddWithValue("@hash", requestHash);
                    failPayCmd.Parameters.AddWithValue("@amount", reservation.TotalAmountInPaise);
                    failPayCmd.Parameters.AddWithValue("@reason", reason);
                    failPayCmd.Parameters.AddWithValue("@createdAt", nowUtc);
                    await failPayCmd.ExecuteNonQueryAsync(innerCt);

                    return ServiceResult<PaymentResultDto>.Fail(
                        StatusCodes.Status402PaymentRequired,
                        reason,
                        "PAYMENT_FAILED");
                }

                // Resolve customer snapshot (explicit payment payload overrides draft on reservation)
                var customerSnapshot = validatedRequestCustomer ?? reservation.Customer;

                // 6. Atomically create booking, booking seats, succeeded payment, mark seats SOLD, confirm reservation
                var bookingId = $"bkg_{Guid.NewGuid():N}"[..20];
                var paymentIdNew = $"pay_{Guid.NewGuid():N}"[..20];
                var bookingReference = GenerateBookingReference();

                await using (var bkgCmd = conn.CreateCommand())
                {
                    bkgCmd.CommandText = """
                        INSERT INTO Bookings (
                            Id, ReservationId, SessionId, EventId, TotalAmountInPaise, BookingReference, CreatedAt,
                            CustomerName, CustomerEmail, CustomerPhoneCountryCode, CustomerPhoneNumber, CustomerPhoneNormalized, PaymentMethod
                        )
                        VALUES (
                            @id, @resId, @sessionId, @eventId, @total, @ref, @createdAt,
                            @cName, @cEmail, @cCode, @cPhone, @cNorm, @payMethod
                        );
                        """;
                    bkgCmd.Parameters.AddWithValue("@id", bookingId);
                    bkgCmd.Parameters.AddWithValue("@resId", reservationId);
                    bkgCmd.Parameters.AddWithValue("@sessionId", sessionId);
                    bkgCmd.Parameters.AddWithValue("@eventId", reservation.EventId);
                    bkgCmd.Parameters.AddWithValue("@total", reservation.TotalAmountInPaise);
                    bkgCmd.Parameters.AddWithValue("@ref", bookingReference);
                    bkgCmd.Parameters.AddWithValue("@createdAt", nowUtc);
                    bkgCmd.Parameters.AddWithValue("@cName", (object?)customerSnapshot?.FullName ?? DBNull.Value);
                    bkgCmd.Parameters.AddWithValue("@cEmail", (object?)customerSnapshot?.Email ?? DBNull.Value);
                    bkgCmd.Parameters.AddWithValue("@cCode", (object?)customerSnapshot?.PhoneCountryCode ?? DBNull.Value);
                    bkgCmd.Parameters.AddWithValue("@cPhone", (object?)customerSnapshot?.PhoneNumber ?? DBNull.Value);
                    bkgCmd.Parameters.AddWithValue("@cNorm", (object?)customerSnapshot?.PhoneNormalized ?? DBNull.Value);
                    bkgCmd.Parameters.AddWithValue("@payMethod", paymentMethod);
                    await bkgCmd.ExecuteNonQueryAsync(innerCt);
                }

                var confirmedSeats = new List<ReservationSeatDto>(reservation.Seats.Count);
                await using (var bsCmd = conn.CreateCommand())
                {
                    bsCmd.CommandText = """
                        INSERT INTO BookingSeats (BookingId, EventId, SeatId, TicketReference, AttendeeName)
                        VALUES (@bookingId, @eventId, @seatId, @ticketRef, @attendee);
                        """;
                    var pBkg = bsCmd.Parameters.Add("@bookingId", SqliteType.Text);
                    var pEvt = bsCmd.Parameters.Add("@eventId", SqliteType.Text);
                    var pSeat = bsCmd.Parameters.Add("@seatId", SqliteType.Text);
                    var pTicketRef = bsCmd.Parameters.Add("@ticketRef", SqliteType.Text);
                    var pAttendee = bsCmd.Parameters.Add("@attendee", SqliteType.Text);

                    foreach (var seat in reservation.Seats)
                    {
                        var ticketRef = $"{bookingReference}-{seat.SeatNumber}";
                        string? attendee = null;
                        if (requestAttendees is not null && requestAttendees.TryGetValue(seat.SeatId, out var reqAtt))
                        {
                            attendee = reqAtt;
                        }
                        else if (!string.IsNullOrWhiteSpace(seat.AttendeeName))
                        {
                            attendee = seat.AttendeeName;
                        }

                        pBkg.Value = bookingId;
                        pEvt.Value = reservation.EventId;
                        pSeat.Value = seat.SeatId;
                        pTicketRef.Value = ticketRef;
                        pAttendee.Value = (object?)attendee ?? DBNull.Value;
                        await bsCmd.ExecuteNonQueryAsync(innerCt);

                        confirmedSeats.Add(seat with
                        {
                            TicketReference = ticketRef,
                            AttendeeName = attendee
                        });
                    }
                }

                await using (var payCmd = conn.CreateCommand())
                {
                    payCmd.CommandText = """
                        INSERT INTO Payments (Id, BookingId, ReservationId, SessionId, IdempotencyKey, RequestHash, AmountInPaise, Status, FailureReason, CreatedAt)
                        VALUES (@id, @bookingId, @resId, @sessionId, @key, @hash, @amount, 'SUCCEEDED', NULL, @createdAt);
                        """;
                    payCmd.Parameters.AddWithValue("@id", paymentIdNew);
                    payCmd.Parameters.AddWithValue("@bookingId", bookingId);
                    payCmd.Parameters.AddWithValue("@resId", reservationId);
                    payCmd.Parameters.AddWithValue("@sessionId", sessionId);
                    payCmd.Parameters.AddWithValue("@key", idempotencyKey);
                    payCmd.Parameters.AddWithValue("@hash", requestHash);
                    payCmd.Parameters.AddWithValue("@amount", reservation.TotalAmountInPaise);
                    payCmd.Parameters.AddWithValue("@createdAt", nowUtc);
                    await payCmd.ExecuteNonQueryAsync(innerCt);
                }

                int soldRows;
                await using (var sellCmd = conn.CreateCommand())
                {
                    sellCmd.CommandText = """
                        UPDATE Seats
                        SET Status = 'SOLD', HoldId = NULL
                        WHERE HoldId = @resId AND Status = 'HELD';
                        """;
                    sellCmd.Parameters.AddWithValue("@resId", reservationId);
                    soldRows = await sellCmd.ExecuteNonQueryAsync(innerCt);
                }

                if (soldRows != reservation.Seats.Count)
                {
                    throw new InvalidOperationException("Failed to mark all reserved seats as SOLD.");
                }

                int confirmedRows;
                await using (var confirmCmd = conn.CreateCommand())
                {
                    confirmCmd.CommandText = """
                        UPDATE Reservations
                        SET Status = 'CONFIRMED'
                        WHERE Id = @resId AND Status = 'ACTIVE';
                        """;
                    confirmCmd.Parameters.AddWithValue("@resId", reservationId);
                    confirmedRows = await confirmCmd.ExecuteNonQueryAsync(innerCt);
                }

                if (confirmedRows != 1)
                {
                    throw new InvalidOperationException("Failed to transition reservation to CONFIRMED.");
                }

                var booking = new BookingDto(
                    Id: bookingId,
                    BookingReference: bookingReference,
                    ReservationId: reservationId,
                    EventId: reservation.EventId,
                    EventName: reservation.EventName,
                    Venue: reservation.Venue,
                    EventDate: reservation.EventDate,
                    TotalAmountInPaise: reservation.TotalAmountInPaise,
                    Status: "CONFIRMED",
                    PaymentStatus: "SUCCEEDED",
                    CreatedAtUtc: nowUtc,
                    Seats: confirmedSeats,
                    Customer: customerSnapshot,
                    PaymentMethod: paymentMethod,
                    QrCodeSvg: _ticketDocs.GenerateQrSvg(bookingReference)
                );

                return ServiceResult<PaymentResultDto>.Ok(new PaymentResultDto(
                    PaymentId: paymentIdNew,
                    BookingId: bookingId,
                    BookingReference: bookingReference,
                    ReservationId: reservationId,
                    AmountInPaise: reservation.TotalAmountInPaise,
                    Status: "SUCCEEDED",
                    CreatedAtUtc: nowUtc,
                    IdempotentReplay: false,
                    Booking: booking
                ));
            }, innerCt);
        }, ct);
    }

    public async Task<ServiceResult<List<BookingDto>>> GetBookingsForSessionAsync(
        string sessionId,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<List<BookingDto>>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        await using var conn = await _db.OpenConnectionAsync(ct);

        var bookings = new List<BookingDto>();
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT
                    b.Id,
                    b.BookingReference,
                    b.ReservationId,
                    b.EventId,
                    e.Name,
                    e.Venue,
                    e.EventDate,
                    b.TotalAmountInPaise,
                    b.CreatedAt,
                    b.CustomerName,
                    b.CustomerEmail,
                    b.CustomerPhoneCountryCode,
                    b.CustomerPhoneNumber,
                    b.CustomerPhoneNormalized,
                    b.PaymentMethod
                FROM Bookings b
                INNER JOIN Events e ON e.Id = b.EventId
                WHERE b.SessionId = @sessionId
                ORDER BY b.CreatedAt DESC;
                """;
            cmd.Parameters.AddWithValue("@sessionId", sessionId);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                var bookingRef = reader.GetString(1);
                var customer = ReadCustomerFromReader(reader, startCol: 9);
                var paymentMethod = reader.IsDBNull(14) ? null : reader.GetString(14);

                bookings.Add(new BookingDto(
                    Id: reader.GetString(0),
                    BookingReference: bookingRef,
                    ReservationId: reader.GetString(2),
                    EventId: reader.GetString(3),
                    EventName: reader.GetString(4),
                    Venue: reader.GetString(5),
                    EventDate: reader.GetString(6),
                    TotalAmountInPaise: reader.GetInt64(7),
                    Status: "CONFIRMED",
                    PaymentStatus: "SUCCEEDED",
                    CreatedAtUtc: reader.GetString(8),
                    Seats: new List<ReservationSeatDto>(),
                    Customer: customer,
                    PaymentMethod: paymentMethod,
                    QrCodeSvg: _ticketDocs.GenerateQrSvg(bookingRef)
                ));
            }
        }

        foreach (var booking in bookings)
        {
            var seats = await LoadBookingSeatsAsync(conn, booking.Id, ct);
            booking.Seats.AddRange(seats);
        }

        return ServiceResult<List<BookingDto>>.Ok(bookings);
    }

    public async Task<ServiceResult<TicketPdfResult>> GetBookingTicketPdfAsync(
        string bookingId,
        string sessionId,
        CancellationToken ct = default)
    {
        if (!IsValidSessionId(sessionId))
        {
            return ServiceResult<TicketPdfResult>.Fail(
                StatusCodes.Status400BadRequest,
                "A valid X-Session-Id header is required.",
                "INVALID_SESSION");
        }

        await using var conn = await _db.OpenConnectionAsync(ct);

        string? ownerSessionId = null;
        await using (var ownerCmd = conn.CreateCommand())
        {
            ownerCmd.CommandText = "SELECT SessionId FROM Bookings WHERE Id = @id;";
            ownerCmd.Parameters.AddWithValue("@id", bookingId);
            ownerSessionId = (string?)await ownerCmd.ExecuteScalarAsync(ct);
        }

        if (ownerSessionId is null)
        {
            return ServiceResult<TicketPdfResult>.Fail(
                StatusCodes.Status404NotFound,
                "Booking not found.",
                "BOOKING_NOT_FOUND");
        }

        if (!string.Equals(ownerSessionId, sessionId, StringComparison.Ordinal))
        {
            return ServiceResult<TicketPdfResult>.Fail(
                StatusCodes.Status403Forbidden,
                "You do not have permission to download this ticket.",
                "FORBIDDEN_BOOKING");
        }

        var booking = await LoadBookingByIdAsync(conn, bookingId, ct);
        if (booking is null)
        {
            return ServiceResult<TicketPdfResult>.Fail(
                StatusCodes.Status404NotFound,
                "Booking not found.",
                "BOOKING_NOT_FOUND");
        }

        var pdfBytes = _ticketDocs.GenerateTicketPdf(booking);
        return ServiceResult<TicketPdfResult>.Ok(new TicketPdfResult(booking.BookingReference, pdfBytes));
    }

    public async Task<SystemStatusDto> GetSystemStatusAsync(CancellationToken ct = default)
    {
        await ExpireOverdueReservationsAsync(ct);

        await using var conn = await _db.OpenConnectionAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT
                (SELECT COUNT(1) FROM Seats WHERE Status = 'AVAILABLE'),
                (SELECT COUNT(1) FROM Seats WHERE Status = 'HELD'),
                (SELECT COUNT(1) FROM Seats WHERE Status = 'SOLD'),
                (SELECT COUNT(1) FROM Reservations WHERE Status = 'ACTIVE'),
                (SELECT COUNT(1) FROM Reservations WHERE Status = 'EXPIRED'),
                (SELECT COUNT(1) FROM Bookings),
                (SELECT COUNT(1) FROM Seats),
                (SELECT COUNT(1) FROM Payments WHERE Status = 'SUCCEEDED');
            """;

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);

        return new SystemStatusDto(
            AvailableSeats: reader.GetInt32(0),
            HeldSeats: reader.GetInt32(1),
            SoldSeats: reader.GetInt32(2),
            ActiveReservations: reader.GetInt32(3),
            ExpiredReservations: reader.GetInt32(4),
            ConfirmedBookings: reader.GetInt32(5),
            ServerTimeUtc: FormatUtc(DateTimeOffset.UtcNow),
            TotalSeats: reader.GetInt32(6),
            SuccessfulPayments: reader.GetInt32(7),
            DatabaseStatus: "connected",
            BackendStatus: "healthy"
        );
    }

    public async Task<int> ExpireOverdueReservationsAsync(CancellationToken ct = default)
    {
        return await SqliteDbContext.ExecuteWriteWithRetryAsync(async innerCt =>
        {
            await using var conn = await _db.OpenConnectionAsync(innerCt);
            return await SqliteDbContext.ExecuteImmediateTransactionAsync(conn, async () =>
            {
                var nowUtc = FormatUtc(DateTimeOffset.UtcNow);
                return await ExpireOverdueReservationsInternalAsync(conn, nowUtc, innerCt);
            }, innerCt);
        }, ct);
    }

    private async Task<int> ExpireOverdueReservationsInternalAsync(
        SqliteConnection conn,
        string nowUtc,
        CancellationToken ct)
    {
        var overdueIds = new List<string>();
        await using (var findCmd = conn.CreateCommand())
        {
            findCmd.CommandText = """
                SELECT Id
                FROM Reservations
                WHERE Status = 'ACTIVE' AND ExpiresAt <= @nowUtc;
                """;
            findCmd.Parameters.AddWithValue("@nowUtc", nowUtc);

            await using var reader = await findCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                overdueIds.Add(reader.GetString(0));
            }
        }

        if (overdueIds.Count == 0)
        {
            return 0;
        }

        int expiredCount = 0;
        foreach (var resId in overdueIds)
        {
            int updatedRes;
            await using (var expireCmd = conn.CreateCommand())
            {
                expireCmd.CommandText = """
                    UPDATE Reservations
                    SET Status = 'EXPIRED'
                    WHERE Id = @id AND Status = 'ACTIVE' AND ExpiresAt <= @nowUtc;
                    """;
                expireCmd.Parameters.AddWithValue("@id", resId);
                expireCmd.Parameters.AddWithValue("@nowUtc", nowUtc);
                updatedRes = await expireCmd.ExecuteNonQueryAsync(ct);
            }

            if (updatedRes == 1)
            {
                await using var releaseCmd = conn.CreateCommand();
                releaseCmd.CommandText = """
                    UPDATE Seats
                    SET Status = 'AVAILABLE', HoldId = NULL
                    WHERE HoldId = @id AND Status = 'HELD';
                    """;
                releaseCmd.Parameters.AddWithValue("@id", resId);
                await releaseCmd.ExecuteNonQueryAsync(ct);

                expiredCount++;
            }
        }

        if (expiredCount > 0)
        {
            _logger.LogInformation("Expired {Count} overdue seat reservation(s) at {Utc}.", expiredCount, nowUtc);
        }

        return expiredCount;
    }

    private static async Task EnsureSessionExistsAsync(
        SqliteConnection conn,
        string sessionId,
        string nowUtc,
        CancellationToken ct)
    {
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT OR IGNORE INTO Sessions (Id, DisplayName, CreatedAt)
            VALUES (@id, NULL, @createdAt);
            """;
        cmd.Parameters.AddWithValue("@id", sessionId);
        cmd.Parameters.AddWithValue("@createdAt", nowUtc);
        await cmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task<(string SessionId, ReservationDto Dto)?> LoadReservationWithOwnerAsync(
        SqliteConnection conn,
        string reservationId,
        CancellationToken ct)
    {
        string? sessionId = null;
        string? eventId = null;
        string? eventName = null;
        string? venue = null;
        string? eventDate = null;
        string? status = null;
        string? createdAt = null;
        string? expiresAt = null;
        long total = 0;
        CustomerDetailsDto? customer = null;
        Dictionary<string, string>? attendeeMap = null;

        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT
                    r.SessionId,
                    r.EventId,
                    e.Name,
                    e.Venue,
                    e.EventDate,
                    r.Status,
                    r.CreatedAt,
                    r.ExpiresAt,
                    r.TotalAmountInPaise,
                    r.CustomerName,
                    r.CustomerEmail,
                    r.CustomerPhoneCountryCode,
                    r.CustomerPhoneNumber,
                    r.CustomerPhoneNormalized,
                    r.AttendeeNamesJson
                FROM Reservations r
                INNER JOIN Events e ON e.Id = r.EventId
                WHERE r.Id = @id;
                """;
            cmd.Parameters.AddWithValue("@id", reservationId);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct))
            {
                return null;
            }

            sessionId = reader.GetString(0);
            eventId = reader.GetString(1);
            eventName = reader.GetString(2);
            venue = reader.GetString(3);
            eventDate = reader.GetString(4);
            status = reader.GetString(5);
            createdAt = reader.GetString(6);
            expiresAt = reader.GetString(7);
            total = reader.GetInt64(8);
            customer = ReadCustomerFromReader(reader, startCol: 9);

            if (!reader.IsDBNull(14))
            {
                var rawJson = reader.GetString(14);
                try
                {
                    attendeeMap = JsonSerializer.Deserialize<Dictionary<string, string>>(rawJson);
                }
                catch
                {
                    attendeeMap = null;
                }
            }
        }

        var seats = new List<ReservationSeatDto>();
        await using (var seatCmd = conn.CreateCommand())
        {
            seatCmd.CommandText = """
                SELECT s.Id, s.SeatNumber, s.RowNumber, s.Section, rs.PriceInPaise
                FROM ReservationSeats rs
                INNER JOIN Seats s ON s.Id = rs.SeatId
                WHERE rs.ReservationId = @resId
                ORDER BY s.RowNumber ASC, CAST(SUBSTR(s.SeatNumber, 2) AS INTEGER) ASC;
                """;
            seatCmd.Parameters.AddWithValue("@resId", reservationId);

            await using var reader = await seatCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                var seatId = reader.GetString(0);
                string? attendee = null;
                attendeeMap?.TryGetValue(seatId, out attendee);

                seats.Add(new ReservationSeatDto(
                    SeatId: seatId,
                    SeatNumber: reader.GetString(1),
                    RowNumber: reader.GetString(2),
                    Section: reader.GetString(3),
                    PriceInPaise: reader.GetInt64(4),
                    TicketReference: null,
                    AttendeeName: attendee
                ));
            }
        }

        var dto = new ReservationDto(
            Id: reservationId,
            EventId: eventId!,
            EventName: eventName!,
            Venue: venue!,
            EventDate: eventDate!,
            Status: status!,
            CreatedAtUtc: createdAt!,
            ExpiresAtUtc: expiresAt!,
            ServerTimeUtc: FormatUtc(DateTimeOffset.UtcNow),
            TotalAmountInPaise: total,
            Seats: seats,
            Customer: customer
        );

        return (sessionId!, dto);
    }

    private async Task<BookingDto?> LoadBookingByIdAsync(
        SqliteConnection conn,
        string bookingId,
        CancellationToken ct)
    {
        BookingDto? booking = null;
        await using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = """
                SELECT
                    b.Id,
                    b.BookingReference,
                    b.ReservationId,
                    b.EventId,
                    e.Name,
                    e.Venue,
                    e.EventDate,
                    b.TotalAmountInPaise,
                    b.CreatedAt,
                    b.CustomerName,
                    b.CustomerEmail,
                    b.CustomerPhoneCountryCode,
                    b.CustomerPhoneNumber,
                    b.CustomerPhoneNormalized,
                    b.PaymentMethod
                FROM Bookings b
                INNER JOIN Events e ON e.Id = b.EventId
                WHERE b.Id = @id;
                """;
            cmd.Parameters.AddWithValue("@id", bookingId);

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                var bookingRef = reader.GetString(1);
                var customer = ReadCustomerFromReader(reader, startCol: 9);
                var paymentMethod = reader.IsDBNull(14) ? null : reader.GetString(14);

                booking = new BookingDto(
                    Id: reader.GetString(0),
                    BookingReference: bookingRef,
                    ReservationId: reader.GetString(2),
                    EventId: reader.GetString(3),
                    EventName: reader.GetString(4),
                    Venue: reader.GetString(5),
                    EventDate: reader.GetString(6),
                    TotalAmountInPaise: reader.GetInt64(7),
                    Status: "CONFIRMED",
                    PaymentStatus: "SUCCEEDED",
                    CreatedAtUtc: reader.GetString(8),
                    Seats: new List<ReservationSeatDto>(),
                    Customer: customer,
                    PaymentMethod: paymentMethod,
                    QrCodeSvg: _ticketDocs.GenerateQrSvg(bookingRef)
                );
            }
        }

        if (booking is null)
        {
            return null;
        }

        var seats = await LoadBookingSeatsAsync(conn, bookingId, ct);
        booking.Seats.AddRange(seats);
        return booking;
    }

    private static async Task<List<ReservationSeatDto>> LoadBookingSeatsAsync(
        SqliteConnection conn,
        string bookingId,
        CancellationToken ct)
    {
        var seats = new List<ReservationSeatDto>();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT s.Id, s.SeatNumber, s.RowNumber, s.Section, s.PriceInPaise, bs.TicketReference, bs.AttendeeName
            FROM BookingSeats bs
            INNER JOIN Seats s ON s.Id = bs.SeatId
            WHERE bs.BookingId = @bookingId
            ORDER BY s.RowNumber ASC, CAST(SUBSTR(s.SeatNumber, 2) AS INTEGER) ASC;
            """;
        cmd.Parameters.AddWithValue("@bookingId", bookingId);

        await using var reader = await cmd.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            seats.Add(new ReservationSeatDto(
                SeatId: reader.GetString(0),
                SeatNumber: reader.GetString(1),
                RowNumber: reader.GetString(2),
                Section: reader.GetString(3),
                PriceInPaise: reader.GetInt64(4),
                TicketReference: reader.IsDBNull(5) ? null : reader.GetString(5),
                AttendeeName: reader.IsDBNull(6) ? null : reader.GetString(6)
            ));
        }
        return seats;
    }

    private static CustomerDetailsDto? ReadCustomerFromReader(SqliteDataReader reader, int startCol)
    {
        if (reader.IsDBNull(startCol))
        {
            return null;
        }

        var name = reader.GetString(startCol);
        var email = reader.IsDBNull(startCol + 1) ? string.Empty : reader.GetString(startCol + 1);
        var code = reader.IsDBNull(startCol + 2) ? "+91" : reader.GetString(startCol + 2);
        var phone = reader.IsDBNull(startCol + 3) ? string.Empty : reader.GetString(startCol + 3);
        var normalized = reader.IsDBNull(startCol + 4) ? $"{code}{phone}" : reader.GetString(startCol + 4);

        return new CustomerDetailsDto(
            FullName: name,
            Email: email,
            PhoneCountryCode: code,
            PhoneNumber: phone,
            PhoneNormalized: normalized,
            MaskedPhone: CustomerValidator.MaskPhone(code, phone)
        );
    }

    private static List<string> BuildInClauseParameters(SqliteCommand cmd, string prefix, IReadOnlyList<string> values)
    {
        var names = new List<string>(values.Count);
        for (int i = 0; i < values.Count; i++)
        {
            var name = $"{prefix}{i}";
            names.Add(name);
            cmd.Parameters.AddWithValue(name, values[i]);
        }
        return names;
    }

    private static string ComputeRequestHash(string sessionId, string reservationId, bool simulateFailure)
    {
        var payload = $"{sessionId}|{reservationId}|{(simulateFailure ? "FAIL" : "PAY")}";
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(payload));
        return Convert.ToHexString(bytes);
    }

    private static string GenerateBookingReference()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        Span<byte> randomBytes = stackalloc byte[8];
        RandomNumberGenerator.Fill(randomBytes);
        var chars = new char[8];
        for (int i = 0; i < chars.Length; i++)
        {
            chars[i] = alphabet[randomBytes[i] % alphabet.Length];
        }
        return $"SS-{new string(chars)}";
    }
}
