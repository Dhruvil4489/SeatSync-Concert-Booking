using System.Net.Mail;
using System.Text.RegularExpressions;
using SeatSync.Api.Models;

namespace SeatSync.Api.Services;

public static partial class CustomerValidator
{
    [GeneratedRegex(@"^[\p{L}\p{M}][\p{L}\p{M}\s\.\-'\u2019]{1,119}$", RegexOptions.Compiled)]
    private static partial Regex ValidNameRegex();

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$", RegexOptions.Compiled)]
    private static partial Regex SimpleEmailRegex();

    [GeneratedRegex(@"^\+?[1-9]\d{0,3}$", RegexOptions.Compiled)]
    private static partial Regex CountryCodeRegex();

    public static (bool IsValid, string? Error, CustomerDetailsDto? Normalized, Dictionary<string, string> AttendeeNames) Validate(
        CustomerDetailsInput? input)
    {
        if (input is null)
        {
            return (false, "Customer details are required.", null, new Dictionary<string, string>());
        }

        var fullName = (input.FullName ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(fullName) || fullName.Length < 2 || fullName.Length > 120)
        {
            return (false, "Please enter a valid full name (2 to 120 characters).", null, new Dictionary<string, string>());
        }

        if (!ValidNameRegex().IsMatch(fullName))
        {
            return (false, "Full name contains unsupported characters.", null, new Dictionary<string, string>());
        }

        var email = (input.Email ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(email) || email.Length > 160 || !SimpleEmailRegex().IsMatch(email) || !IsValidMailAddress(email))
        {
            return (false, "Please enter a valid email address.", null, new Dictionary<string, string>());
        }

        var rawCode = (input.PhoneCountryCode ?? "+91").Trim();
        if (string.IsNullOrWhiteSpace(rawCode))
        {
            rawCode = "+91";
        }
        if (!rawCode.StartsWith('+'))
        {
            rawCode = "+" + rawCode;
        }
        if (!CountryCodeRegex().IsMatch(rawCode))
        {
            return (false, "Please enter a valid country calling code (e.g., +91).", null, new Dictionary<string, string>());
        }

        var rawPhone = input.PhoneNumber ?? string.Empty;
        var digits = new string(rawPhone.Where(char.IsDigit).ToArray());

        if (rawCode == "+91")
        {
            if (digits.Length != 10)
            {
                return (false, "Please enter a valid 10-digit Indian mobile number.", null, new Dictionary<string, string>());
            }
        }
        else if (digits.Length < 7 || digits.Length > 15)
        {
            return (false, "Please enter a valid mobile number (7 to 15 digits).", null, new Dictionary<string, string>());
        }

        var attendeeNames = new Dictionary<string, string>(StringComparer.Ordinal);
        if (input.AttendeeNames is not null)
        {
            foreach (var (seatId, rawAttendee) in input.AttendeeNames)
            {
                if (string.IsNullOrWhiteSpace(seatId) || string.IsNullOrWhiteSpace(rawAttendee))
                {
                    continue;
                }

                var trimmedAttendee = rawAttendee.Trim();
                if (trimmedAttendee.Length < 2 || trimmedAttendee.Length > 120 || !ValidNameRegex().IsMatch(trimmedAttendee))
                {
                    return (false, "Optional attendee name must be 2 to 120 valid characters.", null, new Dictionary<string, string>());
                }
                attendeeNames[seatId.Trim()] = trimmedAttendee;
            }
        }

        var normalizedPhone = $"{rawCode}{digits}";
        var maskedPhone = MaskPhone(rawCode, digits);

        return (
            true,
            null,
            new CustomerDetailsDto(
                FullName: fullName,
                Email: email,
                PhoneCountryCode: rawCode,
                PhoneNumber: digits,
                PhoneNormalized: normalizedPhone,
                MaskedPhone: maskedPhone
            ),
            attendeeNames
        );
    }

    public static string MaskPhone(string countryCode, string digits)
    {
        if (string.IsNullOrEmpty(digits))
        {
            return string.Empty;
        }

        if (digits.Length <= 4)
        {
            return $"{countryCode} {new string('*', digits.Length)}";
        }

        var visibleTail = digits[^4..];
        var maskedHead = new string('*', digits.Length - 4);
        return $"{countryCode} {maskedHead}{visibleTail}";
    }

    private static bool IsValidMailAddress(string email)
    {
        try
        {
            var parsed = new MailAddress(email);
            return string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }
}
