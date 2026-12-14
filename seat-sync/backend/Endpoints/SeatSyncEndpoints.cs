using SeatSync.Api.Data;
using SeatSync.Api.Models;
using SeatSync.Api.Services;

namespace SeatSync.Api.Endpoints;

public static class SeatSyncEndpoints
{
    private const string SessionHeader = "X-Session-Id";

    public static void MapSeatSyncEndpoints(this WebApplication app)
    {
        var api = app.MapGroup("/api");

        api.MapGet("/health", async (SqliteDbContext db, CancellationToken ct) =>
        {
            await using var conn = await db.OpenConnectionAsync(ct);
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT 1;";
            await cmd.ExecuteScalarAsync(ct);

            return Results.Ok(new
            {
                status = "healthy",
                database = "sqlite",
                serverTimeUtc = BookingService.FormatUtc(DateTimeOffset.UtcNow)
            });
        });

        api.MapGet("/events", async (BookingService bookingService, CancellationToken ct) =>
        {
            var events = await bookingService.GetEventsAsync(ct);
            return Results.Ok(events);
        });

        api.MapGet("/events/{eventId}/seats", async (
            string eventId,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault();
            var result = await bookingService.GetEventSeatsAsync(eventId, sessionId, ct);
            return ToHttpResult(result);
        });

        api.MapPost("/reservations", async (
            CreateReservationRequest? request,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            if (request is null)
            {
                return Results.BadRequest(new ApiErrorResponse("Request body is required.", "INVALID_REQUEST"));
            }

            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.CreateReservationAsync(sessionId, request, ct);
            return ToHttpResult(result);
        });

        api.MapPut("/reservations/{reservationId}/customer", async (
            string reservationId,
            CustomerDetailsInput? request,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            if (request is null)
            {
                return Results.BadRequest(new ApiErrorResponse("Customer details payload is required.", "INVALID_REQUEST"));
            }

            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.UpdateReservationCustomerAsync(reservationId, sessionId, request, ct);
            return ToHttpResult(result);
        });

        api.MapGet("/reservations/{reservationId}", async (
            string reservationId,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.GetReservationAsync(reservationId, sessionId, ct);
            return ToHttpResult(result);
        });

        api.MapDelete("/reservations/{reservationId}", async (
            string reservationId,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.CancelReservationAsync(reservationId, sessionId, ct);
            return ToHttpResult(result);
        });

        api.MapPost("/reservations/{reservationId}/pay", async (
            string reservationId,
            PayReservationRequest? request,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            if (request is null)
            {
                return Results.BadRequest(new ApiErrorResponse("Payment payload is required.", "INVALID_REQUEST"));
            }

            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.ProcessPaymentAsync(reservationId, sessionId, request, ct);
            return ToHttpResult(result);
        });

        api.MapGet("/bookings", async (
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.GetBookingsForSessionAsync(sessionId, ct);
            return ToHttpResult(result);
        });

        api.MapGet("/bookings/{bookingId}/ticket", async (
            string bookingId,
            HttpRequest httpRequest,
            BookingService bookingService,
            CancellationToken ct) =>
        {
            var sessionId = httpRequest.Headers[SessionHeader].FirstOrDefault() ?? string.Empty;
            var result = await bookingService.GetBookingTicketPdfAsync(bookingId, sessionId, ct);
            if (!result.IsSuccess || result.Value is null)
            {
                return Results.Json(result.Error, statusCode: result.StatusCode);
            }

            var fileName = $"SeatSync-Ticket-{result.Value.BookingReference}.pdf";
            return Results.File(result.Value.PdfBytes, "application/pdf", fileName);
        });

        api.MapGet("/system/status", async (BookingService bookingService, CancellationToken ct) =>
        {
            var status = await bookingService.GetSystemStatusAsync(ct);
            return Results.Ok(status);
        });
    }

    private static IResult ToHttpResult<T>(ServiceResult<T> result)
    {
        if (result.IsSuccess)
        {
            return result.StatusCode == StatusCodes.Status201Created
                ? Results.Created(string.Empty, result.Value)
                : Results.Ok(result.Value);
        }

        return Results.Json(result.Error, statusCode: result.StatusCode);
    }
}
