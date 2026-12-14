using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Options;
using SeatSync.Api.Services;

namespace SeatSync.Api.Data;

public sealed class SqliteDbContext
{
    private readonly string _connectionString;

    public SqliteDbContext(IOptions<ReservationOptions> options, IHostEnvironment env)
    {
        var configuredPath = options.Value.DatabasePath;
        var fullPath = Path.IsPathRooted(configuredPath)
            ? configuredPath
            : Path.Combine(env.ContentRootPath, configuredPath);

        var dir = Path.GetDirectoryName(fullPath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = fullPath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Pooling = true,
            DefaultTimeout = 5
        }.ToString();
    }

    public async Task<SqliteConnection> OpenConnectionAsync(CancellationToken ct = default)
    {
        var conn = new SqliteConnection(_connectionString);
        await conn.OpenAsync(ct);

        await using var pragmaCmd = conn.CreateCommand();
        pragmaCmd.CommandText = """
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            """;
        await pragmaCmd.ExecuteNonQueryAsync(ct);

        return conn;
    }

    public async Task InitializeAsync(CancellationToken ct = default)
    {
        await using var conn = await OpenConnectionAsync(ct);

        // Enable WAL mode once at startup for concurrent reads alongside serialized writes.
        await using (var walCmd = conn.CreateCommand())
        {
            walCmd.CommandText = "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;";
            await walCmd.ExecuteNonQueryAsync(ct);
        }

        await ExecuteImmediateTransactionAsync(conn, async () =>
        {
            await using (var schemaCmd = conn.CreateCommand())
            {
                schemaCmd.CommandText = """
                    CREATE TABLE IF NOT EXISTS Sessions (
                        Id TEXT PRIMARY KEY,
                        DisplayName TEXT NULL,
                        CreatedAt TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS Events (
                        Id TEXT PRIMARY KEY,
                        Name TEXT NOT NULL,
                        Venue TEXT NOT NULL,
                        EventDate TEXT NOT NULL,
                        Description TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS Reservations (
                        Id TEXT PRIMARY KEY,
                        SessionId TEXT NOT NULL,
                        EventId TEXT NOT NULL,
                        Status TEXT NOT NULL CHECK (Status IN ('ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED')),
                        CreatedAt TEXT NOT NULL,
                        ExpiresAt TEXT NOT NULL,
                        TotalAmountInPaise INTEGER NOT NULL CHECK (TotalAmountInPaise > 0),
                        CustomerName TEXT NULL,
                        CustomerEmail TEXT NULL,
                        CustomerPhoneCountryCode TEXT NULL,
                        CustomerPhoneNumber TEXT NULL,
                        CustomerPhoneNormalized TEXT NULL,
                        AttendeeNamesJson TEXT NULL,
                        FOREIGN KEY (SessionId) REFERENCES Sessions(Id),
                        FOREIGN KEY (EventId) REFERENCES Events(Id)
                    );

                    CREATE TABLE IF NOT EXISTS Seats (
                        Id TEXT PRIMARY KEY,
                        EventId TEXT NOT NULL,
                        SeatNumber TEXT NOT NULL,
                        RowNumber TEXT NOT NULL,
                        Section TEXT NOT NULL CHECK (Section IN ('VIP', 'Premium', 'Standard')),
                        PriceInPaise INTEGER NOT NULL CHECK (PriceInPaise > 0),
                        Status TEXT NOT NULL CHECK (Status IN ('AVAILABLE', 'HELD', 'SOLD')),
                        HoldId TEXT NULL,
                        FOREIGN KEY (EventId) REFERENCES Events(Id),
                        FOREIGN KEY (HoldId) REFERENCES Reservations(Id),
                        UNIQUE (EventId, SeatNumber)
                    );

                    CREATE TABLE IF NOT EXISTS ReservationSeats (
                        ReservationId TEXT NOT NULL,
                        SeatId TEXT NOT NULL,
                        PriceInPaise INTEGER NOT NULL CHECK (PriceInPaise > 0),
                        PRIMARY KEY (ReservationId, SeatId),
                        FOREIGN KEY (ReservationId) REFERENCES Reservations(Id) ON DELETE CASCADE,
                        FOREIGN KEY (SeatId) REFERENCES Seats(Id)
                    );

                    CREATE TABLE IF NOT EXISTS Bookings (
                        Id TEXT PRIMARY KEY,
                        ReservationId TEXT NOT NULL UNIQUE,
                        SessionId TEXT NOT NULL,
                        EventId TEXT NOT NULL,
                        TotalAmountInPaise INTEGER NOT NULL CHECK (TotalAmountInPaise > 0),
                        BookingReference TEXT NOT NULL UNIQUE,
                        CreatedAt TEXT NOT NULL,
                        CustomerName TEXT NULL,
                        CustomerEmail TEXT NULL,
                        CustomerPhoneCountryCode TEXT NULL,
                        CustomerPhoneNumber TEXT NULL,
                        CustomerPhoneNormalized TEXT NULL,
                        PaymentMethod TEXT NULL,
                        FOREIGN KEY (ReservationId) REFERENCES Reservations(Id),
                        FOREIGN KEY (SessionId) REFERENCES Sessions(Id),
                        FOREIGN KEY (EventId) REFERENCES Events(Id)
                    );

                    CREATE TABLE IF NOT EXISTS BookingSeats (
                        BookingId TEXT NOT NULL,
                        EventId TEXT NOT NULL,
                        SeatId TEXT NOT NULL,
                        TicketReference TEXT NULL,
                        AttendeeName TEXT NULL,
                        PRIMARY KEY (BookingId, SeatId),
                        UNIQUE (EventId, SeatId),
                        FOREIGN KEY (BookingId) REFERENCES Bookings(Id) ON DELETE CASCADE,
                        FOREIGN KEY (EventId) REFERENCES Events(Id),
                        FOREIGN KEY (SeatId) REFERENCES Seats(Id)
                    );

                    CREATE TABLE IF NOT EXISTS Payments (
                        Id TEXT PRIMARY KEY,
                        BookingId TEXT NULL,
                        ReservationId TEXT NOT NULL,
                        SessionId TEXT NOT NULL,
                        IdempotencyKey TEXT NOT NULL,
                        RequestHash TEXT NOT NULL,
                        AmountInPaise INTEGER NOT NULL CHECK (AmountInPaise > 0),
                        Status TEXT NOT NULL CHECK (Status IN ('SUCCEEDED', 'FAILED')),
                        FailureReason TEXT NULL,
                        CreatedAt TEXT NOT NULL,
                        FOREIGN KEY (BookingId) REFERENCES Bookings(Id),
                        FOREIGN KEY (ReservationId) REFERENCES Reservations(Id),
                        FOREIGN KEY (SessionId) REFERENCES Sessions(Id),
                        UNIQUE (SessionId, IdempotencyKey)
                    );

                    CREATE INDEX IF NOT EXISTS IX_Seats_Event_Status ON Seats(EventId, Status);
                    CREATE INDEX IF NOT EXISTS IX_Seats_HoldId ON Seats(HoldId);
                    CREATE INDEX IF NOT EXISTS IX_Reservations_Status_ExpiresAt ON Reservations(Status, ExpiresAt);
                    CREATE INDEX IF NOT EXISTS IX_Reservations_SessionId ON Reservations(SessionId);
                    CREATE INDEX IF NOT EXISTS IX_Bookings_Session_Created ON Bookings(SessionId, CreatedAt);
                    CREATE UNIQUE INDEX IF NOT EXISTS IX_Payments_Reservation_Succeeded
                        ON Payments(ReservationId) WHERE Status = 'SUCCEEDED';
                    """;
                await schemaCmd.ExecuteNonQueryAsync(ct);
            }

            // Safely migrate existing databases without disturbing existing bookings or seats.
            await ApplyAdditiveMigrationsAsync(conn, ct);
            await SeedConcertDataAsync(conn, ct);
        }, ct);
    }

    private static async Task ApplyAdditiveMigrationsAsync(SqliteConnection conn, CancellationToken ct)
    {
        await EnsureColumnsAsync(conn, "Reservations", new (string Name, string Definition)[]
        {
            ("CustomerName", "TEXT NULL"),
            ("CustomerEmail", "TEXT NULL"),
            ("CustomerPhoneCountryCode", "TEXT NULL"),
            ("CustomerPhoneNumber", "TEXT NULL"),
            ("CustomerPhoneNormalized", "TEXT NULL"),
            ("AttendeeNamesJson", "TEXT NULL")
        }, ct);

        await EnsureColumnsAsync(conn, "Bookings", new (string Name, string Definition)[]
        {
            ("CustomerName", "TEXT NULL"),
            ("CustomerEmail", "TEXT NULL"),
            ("CustomerPhoneCountryCode", "TEXT NULL"),
            ("CustomerPhoneNumber", "TEXT NULL"),
            ("CustomerPhoneNormalized", "TEXT NULL"),
            ("PaymentMethod", "TEXT NULL")
        }, ct);

        await EnsureColumnsAsync(conn, "BookingSeats", new (string Name, string Definition)[]
        {
            ("TicketReference", "TEXT NULL"),
            ("AttendeeName", "TEXT NULL")
        }, ct);

        // Backfill TicketReference for any legacy confirmed seats created prior to this migration.
        await using var backfillCmd = conn.CreateCommand();
        backfillCmd.CommandText = """
            UPDATE BookingSeats
            SET TicketReference = (
                SELECT b.BookingReference || '-' || s.SeatNumber
                FROM Bookings b
                INNER JOIN Seats s ON s.Id = BookingSeats.SeatId
                WHERE b.Id = BookingSeats.BookingId
            )
            WHERE TicketReference IS NULL;
            """;
        await backfillCmd.ExecuteNonQueryAsync(ct);
    }

    private static async Task EnsureColumnsAsync(
        SqliteConnection conn,
        string tableName,
        (string Name, string Definition)[] columns,
        CancellationToken ct)
    {
        var existing = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        await using (var infoCmd = conn.CreateCommand())
        {
            infoCmd.CommandText = $"PRAGMA table_info({tableName});";
            await using var reader = await infoCmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                existing.Add(reader.GetString(1));
            }
        }

        foreach (var (name, def) in columns)
        {
            if (existing.Contains(name))
            {
                continue;
            }

            await using var alterCmd = conn.CreateCommand();
            alterCmd.CommandText = $"ALTER TABLE {tableName} ADD COLUMN {name} {def};";
            await alterCmd.ExecuteNonQueryAsync(ct);
        }
    }

    private static async Task SeedConcertDataAsync(SqliteConnection conn, CancellationToken ct)
    {
        const string eventId = "neon-nights-2026";

        await using (var checkCmd = conn.CreateCommand())
        {
            checkCmd.CommandText = "SELECT COUNT(1) FROM Events WHERE Id = @id;";
            checkCmd.Parameters.AddWithValue("@id", eventId);
            var exists = Convert.ToInt64(await checkCmd.ExecuteScalarAsync(ct)) > 0;
            if (exists)
            {
                return;
            }
        }

        await using (var eventCmd = conn.CreateCommand())
        {
            eventCmd.CommandText = """
                INSERT INTO Events (Id, Name, Venue, EventDate, Description)
                VALUES (@id, @name, @venue, @date, @desc);
                """;
            eventCmd.Parameters.AddWithValue("@id", eventId);
            eventCmd.Parameters.AddWithValue("@name", "Neon Nights Music Festival");
            eventCmd.Parameters.AddWithValue("@venue", "Starlight Dome Arena, Bengaluru");
            eventCmd.Parameters.AddWithValue("@date", "2026-12-26T14:00:00.000Z");
            eventCmd.Parameters.AddWithValue("@desc", "An electrifying night of synthwave, electronic headliners, and live orchestral visuals under the dome.");
            await eventCmd.ExecuteNonQueryAsync(ct);
        }

        // 8 rows (A-H) x 10 seats (1-10) = 80 seats across VIP, Premium, Standard
        var rows = new (string Row, string Section, long PriceInPaise)[]
        {
            ("A", "VIP", 249900),
            ("B", "VIP", 249900),
            ("C", "Premium", 149900),
            ("D", "Premium", 149900),
            ("E", "Premium", 149900),
            ("F", "Standard", 79900),
            ("G", "Standard", 79900),
            ("H", "Standard", 79900)
        };

        await using var seatCmd = conn.CreateCommand();
        seatCmd.CommandText = """
            INSERT INTO Seats (Id, EventId, SeatNumber, RowNumber, Section, PriceInPaise, Status, HoldId)
            VALUES (@id, @eventId, @seatNumber, @rowNumber, @section, @price, 'AVAILABLE', NULL);
            """;

        var pId = seatCmd.Parameters.Add("@id", SqliteType.Text);
        var pEvent = seatCmd.Parameters.Add("@eventId", SqliteType.Text);
        var pNum = seatCmd.Parameters.Add("@seatNumber", SqliteType.Text);
        var pRow = seatCmd.Parameters.Add("@rowNumber", SqliteType.Text);
        var pSec = seatCmd.Parameters.Add("@section", SqliteType.Text);
        var pPrice = seatCmd.Parameters.Add("@price", SqliteType.Integer);

        foreach (var (row, section, price) in rows)
        {
            for (int col = 1; col <= 10; col++)
            {
                var seatNumber = $"{row}{col}";
                pId.Value = $"{eventId}-{seatNumber}";
                pEvent.Value = eventId;
                pNum.Value = seatNumber;
                pRow.Value = row;
                pSec.Value = section;
                pPrice.Value = price;
                await seatCmd.ExecuteNonQueryAsync(ct);
            }
        }
    }

    public static async Task<T> ExecuteWriteWithRetryAsync<T>(
        Func<CancellationToken, Task<T>> operation,
        CancellationToken ct = default)
    {
        const int maxAttempts = 6;
        for (int attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                return await operation(ct);
            }
            catch (SqliteException ex) when ((ex.SqliteErrorCode == 5 || ex.SqliteErrorCode == 6) && attempt < maxAttempts)
            {
                // Bounded jittered backoff only for transient SQLITE_BUSY / SQLITE_LOCKED contention.
                var delayMs = Random.Shared.Next(15, 45) * attempt;
                await Task.Delay(delayMs, ct);
            }
        }

        // Final attempt lets any remaining SqliteException surface cleanly.
        return await operation(ct);
    }

    public static async Task ExecuteImmediateTransactionAsync(
        SqliteConnection conn,
        Func<Task> action,
        CancellationToken ct = default)
    {
        await ExecuteImmediateTransactionAsync<object?>(conn, async () =>
        {
            await action();
            return null;
        }, ct);
    }

    public static async Task<T> ExecuteImmediateTransactionAsync<T>(
        SqliteConnection conn,
        Func<Task<T>> action,
        CancellationToken ct = default)
    {
        await using (var beginCmd = conn.CreateCommand())
        {
            beginCmd.CommandText = "BEGIN IMMEDIATE;";
            await beginCmd.ExecuteNonQueryAsync(ct);
        }

        try
        {
            var result = await action();

            await using var commitCmd = conn.CreateCommand();
            commitCmd.CommandText = "COMMIT;";
            await commitCmd.ExecuteNonQueryAsync(ct);

            return result;
        }
        catch
        {
            try
            {
                await using var rollbackCmd = conn.CreateCommand();
                rollbackCmd.CommandText = "ROLLBACK;";
                await rollbackCmd.ExecuteNonQueryAsync(CancellationToken.None);
            }
            catch
            {
                // Best effort rollback
            }
            throw;
        }
    }
}
