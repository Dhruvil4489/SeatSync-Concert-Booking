using Microsoft.Extensions.Options;
using SeatSync.Api.Services;

namespace SeatSync.Api.BackgroundServices;

public sealed class ReservationExpiryWorker : BackgroundService
{
    private readonly BookingService _bookingService;
    private readonly ReservationOptions _options;
    private readonly ILogger<ReservationExpiryWorker> _logger;

    public ReservationExpiryWorker(
        BookingService bookingService,
        IOptions<ReservationOptions> options,
        ILogger<ReservationExpiryWorker> logger)
    {
        _bookingService = bookingService;
        _options = options.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var interval = TimeSpan.FromSeconds(Math.Max(1, _options.CleanupIntervalSeconds));
        using var timer = new PeriodicTimer(interval);

        _logger.LogInformation("Reservation expiry worker started (interval: {IntervalSeconds}s).", interval.TotalSeconds);

        while (!stoppingToken.IsCancellationRequested && await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await _bookingService.ExpireOverdueReservationsAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during scheduled reservation expiration cleanup.");
            }
        }
    }
}
