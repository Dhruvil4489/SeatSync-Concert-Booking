using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SeatSync.Api.Models;
using SeatSync.Api.Services;
using Xunit;

namespace SeatSync.Tests;

public sealed class SeatSyncTestFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _dbPath;
    private readonly int _holdDurationSeconds;
    private readonly int _cleanupIntervalSeconds;

    public SeatSyncTestFactory(int holdDurationSeconds = 120, int cleanupIntervalSeconds = 1)
    {
        _dbPath = Path.Combine(Path.GetTempPath(), $"seatsync-test-{Guid.NewGuid():N}.db");
        _holdDurationSeconds = holdDurationSeconds;
        _cleanupIntervalSeconds = cleanupIntervalSeconds;
    }

    public string DbPath => _dbPath;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["SeatSync:DatabasePath"] = _dbPath,
                ["SeatSync:HoldDurationSeconds"] = _holdDurationSeconds.ToString(),
                ["SeatSync:MaxSeatsPerReservation"] = "6",
                ["SeatSync:CleanupIntervalSeconds"] = _cleanupIntervalSeconds.ToString(),
            });
        });
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        SqliteConnection.ClearAllPools();
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var path = _dbPath + suffix;
            if (File.Exists(path))
            {
                try { File.Delete(path); } catch { /* best effort cleanup */ }
            }
        }
    }

    public HttpClient CreateUserClient(string? sessionId = null)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add("X-Session-Id", sessionId ?? $"user-{Guid.NewGuid():N}");
        return client;
    }

    public async Task<T> QueryDbAsync<T>(Func<SqliteConnection, Task<T>> query)
    {
        await using var conn = new SqliteConnection($"Data Source={_dbPath};Pooling=False");
        await conn.OpenAsync();
        return await query(conn);
    }
}

public class BookingIntegrationTests
{
    private const string EventId = "neon-nights-2026";
    private const string SeatA1 = "neon-nights-2026-A1";
    private const string SeatA2 = "neon-nights-2026-A2";
    private const string SeatC1 = "neon-nights-2026-C1";
    private const string SeatF1 = "neon-nights-2026-F1";

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task T01_ViewAvailableSeats_Returns80SeededSeatsAcrossThreeTiers()
    {
        await using var factory = new SeatSyncTestFactory();
        using var client = factory.CreateUserClient();

        var response = await client.GetAsync($"/api/events/{EventId}/seats");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var payload = await response.Content.ReadFromJsonAsync<SeatsResponseDto>(JsonOpts);
        Assert.NotNull(payload);
        Assert.Equal(80, payload.Seats.Count);
        Assert.Equal(80, payload.Event.AvailableSeats);
        Assert.Equal(20, payload.Seats.Count(s => s.Section == "VIP" && s.PriceInPaise == 249900));
        Assert.Equal(30, payload.Seats.Count(s => s.Section == "Premium" && s.PriceInPaise == 149900));
        Assert.Equal(30, payload.Seats.Count(s => s.Section == "Standard" && s.PriceInPaise == 79900));
        Assert.All(payload.Seats, s => Assert.Equal("AVAILABLE", s.Status));
    }

    [Fact]
    public async Task T02_ReserveSingleSeat_MarksSeatHeldInDatabase()
    {
        await using var factory = new SeatSyncTestFactory();
        using var client = factory.CreateUserClient();

        var res = await client.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);

        var reservation = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);
        Assert.NotNull(reservation);
        Assert.Equal("ACTIVE", reservation.Status);
        Assert.Equal(249900, reservation.TotalAmountInPaise);
        Assert.Single(reservation.Seats);

        var dbState = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT Status, HoldId FROM Seats WHERE Id = @id;";
            cmd.Parameters.AddWithValue("@id", SeatA1);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetString(0), r.IsDBNull(1) ? null : r.GetString(1));
        });

        Assert.Equal("HELD", dbState.Item1);
        Assert.Equal(reservation.Id, dbState.Item2);
    }

    [Fact]
    public async Task T03_ReserveMultipleSeats_CalculatesAuthoritativeTotal()
    {
        await using var factory = new SeatSyncTestFactory();
        using var client = factory.CreateUserClient();

        var res = await client.PostAsJsonAsync("/api/reservations", new
        {
            eventId = EventId,
            seatIds = new[] { SeatA1, SeatC1, SeatF1 }
        });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);

        var reservation = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);
        Assert.NotNull(reservation);
        Assert.Equal(3, reservation.Seats.Count);
        Assert.Equal(249900 + 149900 + 79900, reservation.TotalAmountInPaise);
    }

    [Fact]
    public async Task T04_PreventSecondUserFromReservingAlreadyHeldSeat()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, resA.StatusCode);
        var holdA = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var resB = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Conflict, resB.StatusCode);

        var dbHoldId = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT HoldId FROM Seats WHERE Id = @id;";
            cmd.Parameters.AddWithValue("@id", SeatA1);
            return (string?)await cmd.ExecuteScalarAsync();
        });
        Assert.Equal(holdA!.Id, dbHoldId);
    }

    [Fact]
    public async Task T05_TwentySimultaneousReservationsForSameSeat_ExactlyOneSucceeds()
    {
        await using var factory = new SeatSyncTestFactory();
        var clients = Enumerable.Range(1, 20)
            .Select(i => factory.CreateUserClient($"concurrent-user-{i:D2}-{Guid.NewGuid():N}"[..24]))
            .ToList();

        try
        {
            var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var tasks = clients.Select(async c =>
            {
                await barrier.Task;
                return await c.PostAsJsonAsync("/api/reservations", new
                {
                    eventId = EventId,
                    seatIds = new[] { SeatA1 }
                });
            }).ToList();

            barrier.SetResult();
            var responses = await Task.WhenAll(tasks);

            var createdCount = responses.Count(r => r.StatusCode == HttpStatusCode.Created);
            var conflictCount = responses.Count(r => r.StatusCode == HttpStatusCode.Conflict);

            Assert.Equal(1, createdCount);
            Assert.Equal(19, conflictCount);

            var activeReservationCount = await factory.QueryDbAsync(async conn =>
            {
                await using var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT COUNT(1) FROM Reservations WHERE Status = 'ACTIVE';";
                return Convert.ToInt32(await cmd.ExecuteScalarAsync());
            });
            Assert.Equal(1, activeReservationCount);
        }
        finally
        {
            foreach (var c in clients) c.Dispose();
        }
    }

    [Fact]
    public async Task T06_FailedMultiSeatReservation_CreatesNoPartialHold()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        // User A holds A1
        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, resA.StatusCode);

        // User B requests [A2, A1] -> A2 must NOT remain held!
        var resB = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA2, SeatA1 } });
        Assert.Equal(HttpStatusCode.Conflict, resB.StatusCode);

        var seatA2Status = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT Status FROM Seats WHERE Id = @id;";
            cmd.Parameters.AddWithValue("@id", SeatA2);
            return (string?)await cmd.ExecuteScalarAsync();
        });
        Assert.Equal("AVAILABLE", seatA2Status);
    }

    [Fact]
    public async Task T07_T08_T09_AutomaticExpirationReleasesSeatAndBlocksExpiredPayment()
    {
        await using var factory = new SeatSyncTestFactory(holdDurationSeconds: 1, cleanupIntervalSeconds: 1);
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, resA.StatusCode);
        var holdA = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        // Wait for 1s hold + background cleanup sweep
        await Task.Delay(2300);

        // Verify background worker marked it EXPIRED and released SeatA1
        var dbCheck = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT r.Status, s.Status, s.HoldId
                FROM Reservations r, Seats s
                WHERE r.Id = @resId AND s.Id = @seatId;
                """;
            cmd.Parameters.AddWithValue("@resId", holdA!.Id);
            cmd.Parameters.AddWithValue("@seatId", SeatA1);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetString(0), r.GetString(1), r.IsDBNull(2) ? null : r.GetString(2));
        });

        Assert.Equal("EXPIRED", dbCheck.Item1);
        Assert.Equal("AVAILABLE", dbCheck.Item2);
        Assert.Null(dbCheck.Item3);

        // T09: User A cannot pay for expired reservation
        var payExpired = await userA.PostAsJsonAsync($"/api/reservations/{holdA!.Id}/pay", new
        {
            idempotencyKey = "idem-expired-attempt-001"
        });
        Assert.Equal(HttpStatusCode.Gone, payExpired.StatusCode);

        // T08: User B can now reserve the released seat
        var resB = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, resB.StatusCode);
    }

    [Fact]
    public async Task T10_T11_T14_SuccessfulPaymentMarksSoldAndIsIdempotent()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1, SeatA2 } });
        Assert.Equal(HttpStatusCode.Created, resA.StatusCode);
        var hold = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        const string key = "idem-key-success-0001";
        var pay1 = await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new { idempotencyKey = key });
        Assert.Equal(HttpStatusCode.OK, pay1.StatusCode);
        var result1 = await pay1.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);
        Assert.NotNull(result1);
        Assert.False(result1.IdempotentReplay);

        // T11: Repeat identical payment request -> returns existing booking without duplicating
        var pay2 = await userA.PostAsJsonAsync($"/api/reservations/{hold.Id}/pay", new { idempotencyKey = key });
        Assert.Equal(HttpStatusCode.OK, pay2.StatusCode);
        var result2 = await pay2.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);
        Assert.NotNull(result2);
        Assert.True(result2.IdempotentReplay);
        Assert.Equal(result1.BookingId, result2.BookingId);
        Assert.Equal(result1.PaymentId, result2.PaymentId);

        // New idempotency key for an already confirmed reservation must NOT create another payment
        var payNewKey = await userA.PostAsJsonAsync($"/api/reservations/{hold.Id}/pay", new { idempotencyKey = "idem-key-brand-new-0002" });
        Assert.Equal(HttpStatusCode.Conflict, payNewKey.StatusCode);

        // Verify DB counts & SOLD status
        var counts = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT
                    (SELECT COUNT(1) FROM Bookings),
                    (SELECT COUNT(1) FROM Payments WHERE Status = 'SUCCEEDED'),
                    (SELECT COUNT(1) FROM Seats WHERE Id IN (@s1, @s2) AND Status = 'SOLD' AND HoldId IS NULL);
                """;
            cmd.Parameters.AddWithValue("@s1", SeatA1);
            cmd.Parameters.AddWithValue("@s2", SeatA2);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetInt32(0), r.GetInt32(1), r.GetInt32(2));
        });
        Assert.Equal((1, 1, 2), counts);

        // T14: Sold seats cannot be reserved by User B
        var reserveSold = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Conflict, reserveSold.StatusCode);
    }

    [Fact]
    public async Task T12_SimultaneousPaymentRequests_CreateOnlyOneBooking()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var hold = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var barrier = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var tasks = Enumerable.Range(1, 10).Select(async i =>
        {
            await barrier.Task;
            return await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
            {
                idempotencyKey = $"idem-parallel-{i:D2}"
            });
        }).ToList();

        barrier.SetResult();
        var responses = await Task.WhenAll(tasks);

        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(9, responses.Count(r => r.StatusCode == HttpStatusCode.Conflict));

        var bookingCount = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT COUNT(1) FROM Bookings;";
            return Convert.ToInt32(await cmd.ExecuteScalarAsync());
        });
        Assert.Equal(1, bookingCount);
    }

    [Fact]
    public async Task T13_RejectPayingForAnotherUsersReservation()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var hold = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var stealAttempt = await userB.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
        {
            idempotencyKey = "idem-unauthorized-001"
        });
        Assert.Equal(HttpStatusCode.Forbidden, stealAttempt.StatusCode);

        var getAttempt = await userB.GetAsync($"/api/reservations/{hold.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, getAttempt.StatusCode);
    }

    [Fact]
    public async Task T15_CancelReservation_ReleasesSeatsToAvailable()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1, SeatA2 } });
        var hold = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var cancelRes = await userA.DeleteAsync($"/api/reservations/{hold!.Id}");
        Assert.Equal(HttpStatusCode.OK, cancelRes.StatusCode);

        var cancelled = await cancelRes.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);
        Assert.Equal("CANCELLED", cancelled!.Status);

        var resB = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1, SeatA2 } });
        Assert.Equal(HttpStatusCode.Created, resB.StatusCode);
    }

    [Fact]
    public async Task T16_StaleExpirationCleanup_DoesNotReleaseNewerHold()
    {
        await using var factory = new SeatSyncTestFactory(holdDurationSeconds: 1, cleanupIntervalSeconds: 60);
        using var userA = factory.CreateUserClient("user-alpha-0001");
        using var userB = factory.CreateUserClient("user-bravo-0002");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var holdA = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        // Wait until Hold A is overdue, then User B creates Hold B (which expires Hold A inside transaction)
        await Task.Delay(1200);
        var resB = await userB.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        Assert.Equal(HttpStatusCode.Created, resB.StatusCode);
        var holdB = await resB.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        // Invoke BookingService expiration cleanup directly (simulating a delayed background sweep)
        using (var scope = factory.Services.CreateScope())
        {
            var svc = scope.ServiceProvider.GetRequiredService<BookingService>();
            await svc.ExpireOverdueReservationsAsync();
        }

        // Hold B must still own SeatA1 because Hold B is not overdue
        var seatHold = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT Status, HoldId FROM Seats WHERE Id = @id;";
            cmd.Parameters.AddWithValue("@id", SeatA1);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetString(0), r.GetString(1));
        });

        Assert.Equal("HELD", seatHold.Item1);
        Assert.Equal(holdB!.Id, seatHold.Item2);
        Assert.NotEqual(holdA!.Id, holdB.Id);
    }

    [Fact]
    public async Task T17_PaymentRacingAgainstExpiration_NeverSellsExpiredSeat()
    {
        await using var factory = new SeatSyncTestFactory(holdDurationSeconds: 1, cleanupIntervalSeconds: 60);
        using var userA = factory.CreateUserClient("user-alpha-0001");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var holdA = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        // Background worker hasn't run yet (60s interval), but timestamp is overdue
        await Task.Delay(1200);

        // Payment must atomically detect expiry, release seat, commit expiry, and return 410 Gone
        var payRes = await userA.PostAsJsonAsync($"/api/reservations/{holdA!.Id}/pay", new
        {
            idempotencyKey = "idem-race-expiry-001"
        });
        Assert.Equal(HttpStatusCode.Gone, payRes.StatusCode);

        var dbState = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT r.Status, s.Status, (SELECT COUNT(1) FROM Bookings)
                FROM Reservations r, Seats s
                WHERE r.Id = @resId AND s.Id = @seatId;
                """;
            cmd.Parameters.AddWithValue("@resId", holdA.Id);
            cmd.Parameters.AddWithValue("@seatId", SeatA1);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetString(0), r.GetString(1), r.GetInt32(2));
        });

        Assert.Equal("EXPIRED", dbState.Item1);
        Assert.Equal("AVAILABLE", dbState.Item2);
        Assert.Equal(0, dbState.Item3);
    }

    [Fact]
    public async Task T18_SimulatedPaymentFailure_LeavesSeatHeldAndCreatesNoBooking()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");

        var resA = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var hold = await resA.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var failPay = await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
        {
            idempotencyKey = "idem-fail-001",
            simulateFailure = true
        });
        Assert.Equal(HttpStatusCode.PaymentRequired, failPay.StatusCode);

        var afterFail = await factory.QueryDbAsync(async conn =>
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT
                    (SELECT COUNT(1) FROM Bookings),
                    (SELECT COUNT(1) FROM Payments WHERE Status = 'SUCCEEDED'),
                    (SELECT Status FROM Seats WHERE Id = @seatId);
                """;
            cmd.Parameters.AddWithValue("@seatId", SeatA1);
            await using var r = await cmd.ExecuteReaderAsync();
            await r.ReadAsync();
            return (r.GetInt32(0), r.GetInt32(1), r.GetString(2));
        });
        Assert.Equal((0, 0, "HELD"), afterFail);

        // User can subsequently retry with a fresh idempotency key and succeed
        var retryPay = await userA.PostAsJsonAsync($"/api/reservations/{hold.Id}/pay", new
        {
            idempotencyKey = "idem-retry-002",
            simulateFailure = false
        });
        Assert.Equal(HttpStatusCode.OK, retryPay.StatusCode);
    }

    [Fact]
    public async Task T19_ServerSidePrices_CannotBeManipulatedByClientPayload()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");

        // Attempt to inject forged price fields in JSON payload
        var res = await userA.PostAsJsonAsync("/api/reservations", new
        {
            eventId = EventId,
            seatIds = new[] { SeatA1 },
            totalAmountInPaise = 100,
            priceInPaise = 100
        });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);

        var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);
        Assert.Equal(249900, hold!.TotalAmountInPaise);

        var pay = await userA.PostAsJsonAsync($"/api/reservations/{hold.Id}/pay", new
        {
            idempotencyKey = "idem-price-check-001",
            amountInPaise = 100
        });
        Assert.Equal(HttpStatusCode.OK, pay.StatusCode);

        var result = await pay.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);
        Assert.Equal(249900, result!.AmountInPaise);
    }

    [Fact]
    public async Task T20_BookingsPersistInDatabaseAndSurviveSessionReload()
    {
        await using var factory = new SeatSyncTestFactory();
        const string session = "persistent-demo-session-123";

        using (var firstClient = factory.CreateUserClient(session))
        {
            var res = await firstClient.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatC1 } });
            var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

            var pay = await firstClient.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
            {
                idempotencyKey = "idem-persist-001"
            });
            Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
        }

        // Fresh HTTP client simulating a page refresh with the persisted session ID
        using var refreshedClient = factory.CreateUserClient(session);
        var bookingsRes = await refreshedClient.GetAsync("/api/bookings");
        Assert.Equal(HttpStatusCode.OK, bookingsRes.StatusCode);

        var bookings = await bookingsRes.Content.ReadFromJsonAsync<List<BookingDto>>(JsonOpts);
        Assert.NotNull(bookings);
        Assert.Single(bookings);
        Assert.Equal(149900, bookings[0].TotalAmountInPaise);
        Assert.Equal("C1", bookings[0].Seats[0].SeatNumber);
    }

    [Fact]
    public async Task Validation_RejectsDuplicateSeatsAndOverLimitAndReusedIdempotencyKeyAcrossReservations()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-alpha-0001");

        var dupRes = await userA.PostAsJsonAsync("/api/reservations", new
        {
            eventId = EventId,
            seatIds = new[] { SeatA1, SeatA1 }
        });
        Assert.Equal(HttpStatusCode.BadRequest, dupRes.StatusCode);

        var overLimitRes = await userA.PostAsJsonAsync("/api/reservations", new
        {
            eventId = EventId,
            seatIds = new[]
            {
                SeatA1, SeatA2, "neon-nights-2026-A3", "neon-nights-2026-A4",
                "neon-nights-2026-A5", "neon-nights-2026-A6", "neon-nights-2026-A7"
            }
        });
        Assert.Equal(HttpStatusCode.BadRequest, overLimitRes.StatusCode);

        // Idempotency key reuse across two different reservations must return 409 Conflict
        var r1 = await (await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } }))
            .Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);
        var r2 = await (await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA2 } }))
            .Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        const string sharedKey = "idem-shared-across-res-001";
        var p1 = await userA.PostAsJsonAsync($"/api/reservations/{r1!.Id}/pay", new { idempotencyKey = sharedKey });
        Assert.Equal(HttpStatusCode.OK, p1.StatusCode);

        var p2 = await userA.PostAsJsonAsync($"/api/reservations/{r2!.Id}/pay", new { idempotencyKey = sharedKey });
        Assert.Equal(HttpStatusCode.Conflict, p2.StatusCode);
    }

    [Fact]
    public async Task T21_CustomerDetailsValidation_RejectsInvalidAndPersistsValidSnapshot()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-customer-0001");

        var res = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1, SeatA2 } });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        // Invalid empty name, bad email, bad phone must return 400
        var badName = await userA.PutAsJsonAsync($"/api/reservations/{hold!.Id}/customer", new
        {
            fullName = "   ",
            email = "valid@example.com",
            phoneCountryCode = "+91",
            phoneNumber = "9876543210"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badName.StatusCode);

        var badEmail = await userA.PutAsJsonAsync($"/api/reservations/{hold.Id}/customer", new
        {
            fullName = "Aarav Mehta",
            email = "not-an-email",
            phoneCountryCode = "+91",
            phoneNumber = "9876543210"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badEmail.StatusCode);

        var badPhone = await userA.PutAsJsonAsync($"/api/reservations/{hold.Id}/customer", new
        {
            fullName = "Aarav Mehta",
            email = "aarav@example.com",
            phoneCountryCode = "+91",
            phoneNumber = "12345"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badPhone.StatusCode);

        // Valid Unicode + hyphen + apostrophe name and formatted phone
        var validUpdate = await userA.PutAsJsonAsync($"/api/reservations/{hold.Id}/customer", new
        {
            fullName = "Aarav O'Connor-Sánchez",
            email = "aarav.sanchez@example.com",
            phoneCountryCode = "+91",
            phoneNumber = "98765-43210",
            attendeeNames = new Dictionary<string, string>
            {
                [SeatA1] = "Aarav O'Connor-Sánchez",
                [SeatA2] = "Meera Kapoor"
            }
        });
        Assert.Equal(HttpStatusCode.OK, validUpdate.StatusCode);

        var pay = await userA.PostAsJsonAsync($"/api/reservations/{hold.Id}/pay", new
        {
            idempotencyKey = "idem-cust-0001",
            paymentMethod = "Simulated UPI"
        });
        Assert.Equal(HttpStatusCode.OK, pay.StatusCode);

        var paymentResult = await pay.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);
        Assert.NotNull(paymentResult?.Booking.Customer);
        Assert.Equal("Aarav O'Connor-Sánchez", paymentResult.Booking.Customer.FullName);
        Assert.Equal("+919876543210", paymentResult.Booking.Customer.PhoneNormalized);
        Assert.Equal("+91 ******3210", paymentResult.Booking.Customer.MaskedPhone);
        Assert.Equal("Meera Kapoor", paymentResult.Booking.Seats.Single(s => s.SeatId == SeatA2).AttendeeName);
        Assert.All(paymentResult.Booking.Seats, s => Assert.StartsWith(paymentResult.BookingReference, s.TicketReference));
    }

    [Fact]
    public async Task T22_PdfTicketDownload_GeneratesValidPdfAndEnforcesOwnership()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-pdf-owner-001");
        using var userB = factory.CreateUserClient("user-pdf-other-002");

        var res = await userA.PostAsJsonAsync("/api/reservations", new
        {
            eventId = EventId,
            seatIds = new[] { SeatA1, SeatC1, SeatF1 }
        });
        var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var pay = await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
        {
            idempotencyKey = "idem-pdf-0001",
            paymentMethod = "Simulated Debit/Credit Card",
            customer = new
            {
                fullName = "Priya Sharma-Venkateshwaran",
                email = "priya@example.com",
                phoneCountryCode = "+91",
                phoneNumber = "9811122233"
            }
        });
        Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
        var paid = await pay.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);

        // Owner downloads genuine PDF
        var pdfResponse = await userA.GetAsync($"/api/bookings/{paid!.BookingId}/ticket");
        Assert.Equal(HttpStatusCode.OK, pdfResponse.StatusCode);
        Assert.Equal("application/pdf", pdfResponse.Content.Headers.ContentType?.MediaType);
        Assert.Contains($"SeatSync-Ticket-{paid.BookingReference}.pdf", pdfResponse.Content.Headers.ContentDisposition?.ToString());

        var bytes = await pdfResponse.Content.ReadAsByteArrayAsync();
        Assert.True(bytes.Length > 2000);
        var header = System.Text.Encoding.ASCII.GetString(bytes, 0, 5);
        Assert.Equal("%PDF-", header);

        // Unauthorized user cannot download owner's PDF
        var forbiddenPdf = await userB.GetAsync($"/api/bookings/{paid.BookingId}/ticket");
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenPdf.StatusCode);

        // Unknown booking returns 404
        var missingPdf = await userA.GetAsync("/api/bookings/bkg_doesnotexist/ticket");
        Assert.Equal(HttpStatusCode.NotFound, missingPdf.StatusCode);
    }

    [Fact]
    public async Task T23_QrCodeAndPublicEndpoints_NeverExposeCustomerPii()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("user-privacy-0001");
        using var publicUser = factory.CreateUserClient("user-public-0002");

        var res = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var pay = await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
        {
            idempotencyKey = "idem-privacy-0001",
            customer = new
            {
                fullName = "Confidential Name Test",
                email = "secret.person@example.com",
                phoneCountryCode = "+91",
                phoneNumber = "9988776655"
            }
        });
        var paid = await pay.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);

        Assert.NotNull(paid?.Booking.QrCodeSvg);
        Assert.Contains("<svg", paid.Booking.QrCodeSvg);

        var seatsJson = await publicUser.GetStringAsync($"/api/events/{EventId}/seats");
        var statusJson = await publicUser.GetStringAsync("/api/system/status");

        Assert.DoesNotContain("secret.person@example.com", seatsJson);
        Assert.DoesNotContain("9988776655", seatsJson);
        Assert.DoesNotContain("Confidential Name Test", seatsJson);

        Assert.DoesNotContain("secret.person@example.com", statusJson);
        Assert.DoesNotContain("9988776655", statusJson);
        Assert.DoesNotContain("Confidential Name Test", statusJson);
    }

    [Fact]
    public async Task T24_LegacyDatabaseWithoutCustomerColumns_MigratesSafelyAndDownloadsPdf()
    {
        await using var factory = new SeatSyncTestFactory();
        using var userA = factory.CreateUserClient("legacy-session-0001");

        // Pay WITHOUT customer details (simulating legacy booking)
        var res = await userA.PostAsJsonAsync("/api/reservations", new { eventId = EventId, seatIds = new[] { SeatA1 } });
        var hold = await res.Content.ReadFromJsonAsync<ReservationDto>(JsonOpts);

        var pay = await userA.PostAsJsonAsync($"/api/reservations/{hold!.Id}/pay", new
        {
            idempotencyKey = "idem-legacy-0001"
        });
        Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
        var paid = await pay.Content.ReadFromJsonAsync<PaymentResultDto>(JsonOpts);
        Assert.Null(paid!.Booking.Customer);

        // Legacy booking still renders valid PDF with Guest fallback
        var pdfRes = await userA.GetAsync($"/api/bookings/{paid.BookingId}/ticket");
        Assert.Equal(HttpStatusCode.OK, pdfRes.StatusCode);
        var bytes = await pdfRes.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(bytes, 0, 5));
    }
}
