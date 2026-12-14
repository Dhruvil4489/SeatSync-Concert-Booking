using System.Globalization;
using QRCoder;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using SeatSync.Api.Models;

namespace SeatSync.Api.Services;

public sealed class TicketDocumentService
{
    public string GenerateQrSvg(string reference)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(reference, QRCodeGenerator.ECCLevel.M);
        var svg = new SvgQRCode(data);
        return svg.GetGraphic(4, "#0B0F1F", "#FFFFFF", drawQuietZones: true);
    }

    public byte[] GenerateQrPngBytes(string reference)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(reference, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data);
        return png.GetGraphic(8);
    }

    public byte[] GenerateTicketPdf(BookingDto booking)
    {
        var customerName = booking.Customer?.FullName ?? "Guest Attendee";
        var maskedPhone = booking.Customer?.MaskedPhone ?? "Not provided";
        var paymentMethod = string.IsNullOrWhiteSpace(booking.PaymentMethod)
            ? "Simulated Checkout"
            : booking.PaymentMethod;

        var formattedEventDate = FormatDateForTicket(booking.EventDate);
        var formattedBookedAt = FormatTimestampForTicket(booking.CreatedAtUtc);

        return Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.PageColor(Colors.White);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor("#0F172A"));

                page.Header().Column(header =>
                {
                    header.Item().Background("#0B0F1F").Padding(18).Row(row =>
                    {
                        row.RelativeItem().Column(col =>
                        {
                            col.Item().Text("SEATSYNC  •  DIGITAL ADMISSION PASS")
                                .FontSize(9).SemiBold().FontColor("#C4B5FD");
                            col.Item().PaddingTop(4).Text(booking.EventName)
                                .FontSize(18).Bold().FontColor(Colors.White);
                            col.Item().PaddingTop(2).Text($"{booking.Venue}, {booking.City}  •  {formattedEventDate}")
                                .FontSize(10).FontColor("#CBD5E1");
                        });

                        row.ConstantItem(150).AlignRight().AlignMiddle().Column(col =>
                        {
                            col.Item().AlignRight().Text("BOOKING REFERENCE")
                                .FontSize(8).SemiBold().FontColor("#94A3B8");
                            col.Item().AlignRight().PaddingTop(2).Text(booking.BookingReference)
                                .FontSize(14).Bold().FontColor("#34D399");
                            col.Item().AlignRight().PaddingTop(2).Text($"{booking.Seats.Count} Seat(s)")
                                .FontSize(9).FontColor("#E2E8F0");
                        });
                    });

                    header.Item().Height(4).Background("#7C3AED");
                });

                page.Content().PaddingTop(14).Column(content =>
                {
                    // Booking & Customer Summary Card
                    content.Item().Border(1).BorderColor("#CBD5E1").Background("#F8FAFC").Padding(14).Column(summary =>
                    {
                        summary.Item().Row(row =>
                        {
                            row.RelativeItem().Column(c =>
                            {
                                c.Item().Text("PASS HOLDER").FontSize(8).SemiBold().FontColor("#64748B");
                                c.Item().PaddingTop(2).Text(customerName).FontSize(12).Bold().FontColor("#0F172A");
                                c.Item().PaddingTop(2).Text($"Mobile: {maskedPhone}").FontSize(9).FontColor("#475569");
                            });

                            row.RelativeItem().Column(c =>
                            {
                                c.Item().Text("PAYMENT SUMMARY").FontSize(8).SemiBold().FontColor("#64748B");
                                c.Item().PaddingTop(2).Text(FormatInrAscii(booking.TotalAmountInPaise))
                                    .FontSize(12).Bold().FontColor("#047857");
                                c.Item().PaddingTop(2).Text($"{booking.PaymentStatus} (Simulated) • {paymentMethod}")
                                    .FontSize(9).FontColor("#475569");
                            });

                            row.ConstantItem(140).AlignRight().Column(c =>
                            {
                                c.Item().AlignRight().Text("ISSUED ON").FontSize(8).SemiBold().FontColor("#64748B");
                                c.Item().AlignRight().PaddingTop(2).Text(formattedBookedAt).FontSize(9).FontColor("#0F172A");
                                c.Item().AlignRight().PaddingTop(2).Text($"ID: {booking.Id}").FontSize(8).FontColor("#64748B");
                            });
                        });
                    });

                    content.Item().PaddingTop(14).PaddingBottom(6).Text("CONFIRMED SEAT ADMISSION PASSES")
                        .FontSize(10).Bold().FontColor("#4C1D95");

                    // Individual ticket card per seat (prevents clipping across pages)
                    foreach (var seat in booking.Seats)
                    {
                        var ticketRef = seat.TicketReference ?? $"{booking.BookingReference}-{seat.SeatNumber}";
                        var attendee = string.IsNullOrWhiteSpace(seat.AttendeeName) ? customerName : seat.AttendeeName;
                        var qrBytes = GenerateQrPngBytes(ticketRef);

                        content.Item().PaddingBottom(10).ShowEntire().Border(1).BorderColor("#CBD5E1").Row(ticketRow =>
                        {
                            // Left accent strip
                            ticketRow.ConstantItem(8).Background(SectionColorHex(seat.Section));

                            // Ticket details
                            ticketRow.RelativeItem().Padding(12).Column(col =>
                            {
                                col.Item().Row(top =>
                                {
                                    top.RelativeItem().Column(left =>
                                    {
                                        left.Item().Text($"{seat.Section.ToUpperInvariant()} TIER  •  ROW {seat.RowNumber}")
                                            .FontSize(8).Bold().FontColor(SectionColorHex(seat.Section));
                                        left.Item().PaddingTop(2).Text($"Seat {seat.SeatNumber}")
                                            .FontSize(16).Bold().FontColor("#0F172A");
                                    });

                                    top.ConstantItem(120).AlignRight().Column(right =>
                                    {
                                        right.Item().AlignRight().Text("TICKET PRICE").FontSize(8).SemiBold().FontColor("#64748B");
                                        right.Item().AlignRight().PaddingTop(2).Text(FormatInrAscii(seat.PriceInPaise))
                                            .FontSize(12).Bold().FontColor("#0F172A");
                                    });
                                });

                                col.Item().PaddingTop(8).LineHorizontal(1).LineColor("#E2E8F0");

                                col.Item().PaddingTop(8).Row(meta =>
                                {
                                    meta.RelativeItem().Column(m =>
                                    {
                                        m.Item().Text("ATTENDEE").FontSize(8).SemiBold().FontColor("#64748B");
                                        m.Item().PaddingTop(1).Text(attendee).FontSize(10).SemiBold().FontColor("#0F172A");
                                    });

                                    meta.RelativeItem().Column(m =>
                                    {
                                        m.Item().Text("TICKET REFERENCE").FontSize(8).SemiBold().FontColor("#64748B");
                                        m.Item().PaddingTop(1).Text(ticketRef).FontSize(10).Bold().FontColor("#4C1D95");
                                    });
                                });
                            });

                            // Scannable QR column
                            ticketRow.ConstantItem(110).BorderLeft(1).BorderColor("#E2E8F0").Background("#FFFFFF")
                                .Padding(10).Column(qrCol =>
                                {
                                    qrCol.Item().AlignCenter().Width(76).Height(76).Image(qrBytes);
                                    qrCol.Item().PaddingTop(4).AlignCenter().Text(ticketRef)
                                        .FontSize(7).SemiBold().FontColor("#475569");
                                });
                        });
                    }

                    // Entry instructions & demo disclaimer
                    content.Item().PaddingTop(6).Border(1).BorderColor("#E2E8F0").Background("#F8FAFC").Padding(12).Column(notes =>
                    {
                        notes.Item().Text("IMPORTANT EVENT INSTRUCTIONS").FontSize(9).Bold().FontColor("#0F172A");
                        notes.Item().PaddingTop(4).Text("• Gates open at 6:00 PM IST; headliner showcase begins at 7:30 PM IST at Starlight Dome Arena, Bengaluru.")
                            .FontSize(8.5f).FontColor("#334155");
                        notes.Item().PaddingTop(2).Text("• QR code encodes only a non-sensitive SeatSync ticket reference (no phone, email, or payment data).")
                            .FontSize(8.5f).FontColor("#334155");
                        notes.Item().PaddingTop(4).Text("DEMONSTRATION NOTICE: This is a simulated booking pass generated for the SeatSync technical demonstration and is not valid for real venue admission.")
                            .FontSize(8).Italic().FontColor("#64748B");
                    });
                });

                page.Footer().AlignCenter().Text(x =>
                {
                    x.Span("SeatSync • Your Seat. Your Moment.  |  Reference: ").FontSize(8).FontColor("#64748B");
                    x.Span(booking.BookingReference).FontSize(8).SemiBold().FontColor("#334155");
                    x.Span("  |  Page ").FontSize(8).FontColor("#64748B");
                    x.CurrentPageNumber().FontSize(8).FontColor("#64748B");
                    x.Span(" of ").FontSize(8).FontColor("#64748B");
                    x.TotalPages().FontSize(8).FontColor("#64748B");
                });
            });
        }).GeneratePdf();
    }

    private static string SectionColorHex(string section) => section switch
    {
        "VIP" => "#7C3AED",
        "Premium" => "#4F46E5",
        _ => "#0F766E"
    };

    private static string FormatInrAscii(long paise)
    {
        var rupees = paise / 100m;
        var formatted = rupees.ToString("#,##0", CultureInfo.InvariantCulture);
        return $"INR {formatted}";
    }

    private static string FormatDateForTicket(string isoUtc)
    {
        if (!DateTimeOffset.TryParse(isoUtc, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dto))
        {
            return isoUtc;
        }
        var ist = dto.ToOffset(TimeSpan.FromHours(5.5));
        return ist.ToString("ddd, dd MMM yyyy • h:mm tt 'IST'", CultureInfo.InvariantCulture);
    }

    private static string FormatTimestampForTicket(string isoUtc)
    {
        if (!DateTimeOffset.TryParse(isoUtc, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dto))
        {
            return isoUtc;
        }
        var ist = dto.ToOffset(TimeSpan.FromHours(5.5));
        return ist.ToString("dd MMM yyyy, h:mm tt 'IST'", CultureInfo.InvariantCulture);
    }
}
