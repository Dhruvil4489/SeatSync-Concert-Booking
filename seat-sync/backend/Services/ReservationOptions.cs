namespace SeatSync.Api.Services;

public sealed class ReservationOptions
{
    public const string SectionName = "SeatSync";

    public string DatabasePath { get; set; } = "seatsync.db";
    public int HoldDurationSeconds { get; set; } = 120;
    public int MaxSeatsPerReservation { get; set; } = 6;
    public int CleanupIntervalSeconds { get; set; } = 5;
}
