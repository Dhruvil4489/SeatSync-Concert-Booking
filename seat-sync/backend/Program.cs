using Microsoft.AspNetCore.Diagnostics;
using QuestPDF.Infrastructure;
using SeatSync.Api.BackgroundServices;
using SeatSync.Api.Data;
using SeatSync.Api.Endpoints;
using SeatSync.Api.Models;
using SeatSync.Api.Services;

QuestPDF.Settings.License = LicenseType.Community;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<ReservationOptions>(
    builder.Configuration.GetSection(ReservationOptions.SectionName));

builder.Services.AddSingleton<SqliteDbContext>();
builder.Services.AddSingleton<TicketDocumentService>();
builder.Services.AddSingleton<BookingService>();
builder.Services.AddHostedService<ReservationExpiryWorker>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendLocal", policy =>
    {
        policy.WithOrigins(
                "http://localhost:5173",
                "http://127.0.0.1:5173",
                "http://localhost:4173",
                "http://127.0.0.1:4173")
            .AllowAnyMethod()
            .AllowAnyHeader();
    });
});

var app = builder.Build();

// Initialize SQLite schema, apply additive migrations, and seed concert data before serving requests.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SqliteDbContext>();
    await db.InitializeAsync();
}

app.UseExceptionHandler(errorApp =>
{
    errorApp.Run(async context =>
    {
        var exceptionFeature = context.Features.Get<IExceptionHandlerFeature>();
        var logger = context.RequestServices.GetRequiredService<ILogger<Program>>();

        if (exceptionFeature?.Error is BadHttpRequestException badReq)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            await context.Response.WriteAsJsonAsync(
                new ApiErrorResponse("Malformed request payload.", "MALFORMED_REQUEST", new { badReq.Message }));
            return;
        }

        if (exceptionFeature?.Error is not null)
        {
            logger.LogError(exceptionFeature.Error, "Unhandled exception while processing {Path}.", context.Request.Path);
        }

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(
            new ApiErrorResponse("An unexpected server error occurred.", "INTERNAL_ERROR"));
    });
});

app.UseCors("FrontendLocal");
app.MapSeatSyncEndpoints();

app.Run();

public partial class Program { }
