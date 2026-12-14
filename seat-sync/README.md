# SeatSync — Real-Time Concert Ticket Booking Platform

**Your Seat. Your Moment.**

SeatSync is a commercial-grade, concurrency-safe concert ticket booking platform built with **ASP.NET Core 8 Minimal Web API (C#)**, **SQLite (`Microsoft.Data.Sqlite`)**, **QuestPDF**, **QRCoder**, and **React 18 + Vite + Tailwind CSS**. It prevents double-booking under simultaneous contention, enforces atomic all-or-nothing multi-seat holds, expires unpaid reservations automatically, processes simulated payments with strict idempotency, generates real downloadable PDF admission passes with scannable QR codes, and prepares personalized WhatsApp booking confirmations.

---

## 1. Original Problem & Objectives

When tickets for a high-demand concert go on sale, thousands of users attempt to book the best seats at the exact same moment:

- Users select seats and receive a temporary hold while entering attendee details and completing payment.
- Unpaid holds must expire automatically so seats return to sale.
- **No seat can ever be sold to two people.**
- **No user can be charged for a seat they do not receive.**

### Core Engineering Objectives
1. Correctness enforced by **atomic SQLite database transactions and constraints**—never by frontend state or in-memory locks alone.
2. **All-or-nothing multi-seat reservations** (a failure on one seat leaves zero partial holds).
3. **Automatic hold expiration** via both a background cleanup worker and request-time enforcement.
4. **Multi-step checkout with validated customer & attendee snapshots** stored safely without resetting the reservation timer.
5. **Idempotent simulated payment processing** with server-side authoritative pricing.
6. **Genuine backend-generated PDF tickets (`QuestPDF`) & scannable QR codes (`QRCoder`)** protected by session ownership checks, plus **WhatsApp confirmation sharing**.

---

## 2. Implemented Features

- **Concert Landing Experience (`Neon Nights Music Festival`)**:
  - Hero showcase with *Live Music Experience* badge, artist lineup (*Aether Pulse • Kairo & The Neon Ensemble • DJ Zara Voss*), event date & gates time, venue (*Starlight Dome Arena, Bengaluru*), starting price (`₹799`), live available seat counter, event highlights, ticket tier breakdown, and FAQ section.
- **Interactive 80-Seat Arena Map**:
  - **VIP** (Rows A–B): `₹2,499` (20 seats) | **Premium** (Rows C–E): `₹1,499` (30 seats) | **Standard** (Rows F–H): `₹799` (30 seats).
  - Live category tier filter (`All Tiers`, `VIP`, `Premium`, `Standard`), hover/focus seat inspector strip, real-time seat stats (`Available`, `Currently Held`, `Sold`, `Selected`), Clear Selection, and mobile sticky reservation bar.
  - Enforces maximum **6 seats per reservation** and syncs live availability every 2.5 seconds.
- **4-Step Checkout Journey (`Select Seats → Customer Details → Payment → Confirmation`)**:
  - Server-controlled **120-second countdown** remains visible and continuous across steps without restarting.
  - **Customer & Attendee Details**: Required Full Name (supports Unicode, spaces, hyphens, apostrophes), Email, and Mobile Number (`+91` default with international country codes + E.164 normalization), plus optional per-seat attendee names.
  - **Simulated Checkout**: `Simulated UPI`, `Simulated Debit/Credit Card` (masked demo card `•••• •••• •••• 4242`), and `Simulated Demo Wallet`—zero real PINs, CVVs, OTPs, or card numbers collected. Simulated payment decline testing is cleanly tucked inside a collapsible *Developer Testing Options* section.
- **Digital Admission Pass, Genuine QR Code & PDF Download**:
  - Backend generates genuine ISO/IEC 18004 QR codes (`QRCoder`) encoding **only** the non-sensitive booking/ticket reference (no phone, email, or session tokens).
  - Ownership-protected `GET /api/bookings/{bookingId}/ticket` generates a multi-seat **QuestPDF** admission pass (`SeatSync-Ticket-{BookingReference}.pdf`) with per-seat ticket references, masked phone, scannable QR code, and print-friendly layout.
- **WhatsApp Booking Confirmation Sharing**:
  - **Share on WhatsApp** prepares a URL-encoded confirmation message using the validated normalized phone number and booking details, opening WhatsApp Web/App for user review and sending (plus **Copy Details** and native Web Share fallback where supported).
- **My Bookings & System Status Pages**:
  - **My Bookings**: Search by booking reference/name/seat, sort by newest or amount, view pass preview, download PDF, share on WhatsApp, print, or copy reference.
  - **System Status**: Dedicated technical dashboard showing live SQLite counts, measured API latency, backend/DB health, concurrency guarantees, and reproducible two-browser & CLI race instructions.

---

## 3. Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite, JavaScript, Tailwind CSS, Lucide React, Native Fetch API |
| **Backend** | ASP.NET Core 8 Minimal Web API (C#), `BackgroundService` (`PeriodicTimer`) |
| **PDF & QR** | `QuestPDF` (`2024.12.3`, Community License) & `QRCoder` (`1.6.0`) |
| **Database** | SQLite via `Microsoft.Data.Sqlite` (WAL mode, `PRAGMA foreign_keys = ON`, `BEGIN IMMEDIATE`) |
| **Testing** | xUnit, `Microsoft.AspNetCore.Mvc.Testing` (`WebApplicationFactory<Program>`), parallel `HttpClient` requests |

---

## 4. Project Architecture

```mermaid
flowchart LR
    U1["Browser Session A (React + Vite)"] -->|"HTTP + X-Session-Id"| API["ASP.NET Core Minimal API"]
    U2["Browser Session B (React + Vite)"] -->|"HTTP + X-Session-Id"| API
    API --> SVC["BookingService (Transactions, Validation, Idempotency)"]
    API --> DOC["TicketDocumentService (QuestPDF + QRCoder)"]
    W["ReservationExpiryWorker (BackgroundService)"] -->|"Every 5s"| SVC
    SVC -->|"BEGIN IMMEDIATE + Conditional SQL"| DB[("SQLite WAL Database")]
```

```text
seat-sync/
├── backend/
│   ├── BackgroundServices/
│   │   └── ReservationExpiryWorker.cs
│   ├── Data/
│   │   └── SqliteDbContext.cs
│   ├── Endpoints/
│   │   └── SeatSyncEndpoints.cs
│   ├── Models/
│   │   ├── ApiContracts.cs
│   │   └── DomainModels.cs
│   ├── Properties/
│   │   └── launchSettings.json
│   ├── Services/
│   │   ├── BookingService.cs
│   │   ├── CustomerValidator.cs
│   │   ├── ReservationOptions.cs
│   │   └── TicketDocumentService.cs
│   ├── appsettings.json
│   ├── Program.cs
│   └── SeatSync.Api.csproj
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── BookingSummary.jsx
│   │   │   ├── CheckoutStepper.jsx
│   │   │   ├── CustomerDetailsForm.jsx
│   │   │   ├── Footer.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── PrintableTicket.jsx
│   │   │   ├── SeatLegend.jsx
│   │   │   ├── SeatMap.jsx
│   │   │   └── ToastBanner.jsx
│   │   ├── hooks/
│   │   │   ├── useCountdown.js
│   │   │   └── useEventSeats.js
│   │   ├── pages/
│   │   │   ├── CheckoutPage.jsx
│   │   │   ├── ConfirmationPage.jsx
│   │   │   ├── DashboardPage.jsx
│   │   │   ├── MyBookingsPage.jsx
│   │   │   └── SystemStatusPage.jsx
│   │   ├── services/
│   │   │   └── api.js
│   │   ├── styles/
│   │   │   └── index.css
│   │   ├── utils/
│   │   │   └── whatsapp.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   └── vite.config.js
├── tests/
│   ├── BookingIntegrationTests.cs
│   └── SeatSync.Tests.csproj
├── .gitignore
└── README.md
```

---

## 5. Database Schema & Safe Additive Migrations

All currency values are stored as **integer minor units (paise)**, timestamps are fixed-width **UTC ISO-8601 strings** (`yyyy-MM-ddTHH:mm:ss.fffZ`), and `PRAGMA foreign_keys = ON` is enabled on every connection. `SqliteDbContext.InitializeAsync` performs additive `ALTER TABLE` checks so existing bookings survive upgrades cleanly.

- **`Sessions`**: `(Id PK, DisplayName, CreatedAt)`
- **`Events`**: `(Id PK, Name, Venue, EventDate, Description)`
- **`Seats`**: `(Id PK, EventId FK, SeatNumber, RowNumber, Section, PriceInPaise, Status, HoldId FK)` — `UNIQUE (EventId, SeatNumber)`
- **`Reservations`**: `(Id PK, SessionId FK, EventId FK, Status, CreatedAt, ExpiresAt, TotalAmountInPaise, CustomerName, CustomerEmail, CustomerPhoneCountryCode, CustomerPhoneNumber, CustomerPhoneNormalized, AttendeeNamesJson)`
- **`ReservationSeats`**: `(ReservationId FK, SeatId FK, PriceInPaise, PRIMARY KEY (ReservationId, SeatId))`
- **`Bookings`**: `(Id PK, ReservationId UNIQUE FK, SessionId FK, EventId FK, TotalAmountInPaise, BookingReference UNIQUE, CreatedAt, CustomerName, CustomerEmail, CustomerPhoneCountryCode, CustomerPhoneNumber, CustomerPhoneNormalized, PaymentMethod)`
- **`BookingSeats`**: `(BookingId FK, EventId FK, SeatId FK, TicketReference, AttendeeName, PRIMARY KEY (BookingId, SeatId), UNIQUE (EventId, SeatId))`
- **`Payments`**: `(Id PK, BookingId FK NULL, ReservationId FK, SessionId FK, IdempotencyKey, RequestHash, AmountInPaise, Status, FailureReason, CreatedAt)` — `UNIQUE (SessionId, IdempotencyKey)` and partial unique index `IX_Payments_Reservation_Succeeded ON Payments(ReservationId) WHERE Status = 'SUCCEEDED'`.

---

## 6. Prerequisites & Quick Start

### Prerequisites
- **.NET 8 SDK** (`8.0.x`)
- **Node.js** (`v20+` or `v24.x`) and **npm** (`v10+`)

*(If `.NET 8 SDK` was installed via `dotnet-install.ps1` into `%LOCALAPPDATA%\Microsoft\dotnet`, invoke `& "$env:LOCALAPPDATA\Microsoft\dotnet\dotnet.exe"` or add that directory to `PATH`.)*

### 1. Clone & Start the Backend
```powershell
git clone <YOUR_GITHUB_REPO_URL>
cd seat-sync/backend
dotnet restore
dotnet run --urls "http://localhost:5000"
```

### 2. Install & Start the Frontend
In a separate terminal:
```powershell
cd seat-sync/frontend
npm install
npm run dev -- --port 5173
```

### Application URLs
- **Frontend UI**: `http://localhost:5173`
- **Backend API**: `http://localhost:5000`
- **Health Check**: `http://localhost:5000/api/health`

---

## 7. API Endpoints

All user-scoped endpoints require the `X-Session-Id` header (8–128 alphanumeric/`-`/`_` characters).

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check and server UTC time |
| `GET` | `/api/events` | List events with live available seat counts |
| `GET` | `/api/events/{eventId}/seats` | Seat map, pricing, status, and `heldByCurrentUser` (no customer PII) |
| `POST` | `/api/reservations` | Atomically hold 1–6 seats for 120 seconds (`201` / `409`) |
| `PUT` | `/api/reservations/{reservationId}/customer` | Validate & save customer and optional per-seat attendee details (`200` / `400` / `403` / `410`) |
| `GET` | `/api/reservations/{reservationId}` | Ownership-validated reservation details (`200` / `403` / `404`) |
| `DELETE` | `/api/reservations/{reservationId}` | Cancel active reservation and release seats (`200` / `409` / `410`) |
| `POST` | `/api/reservations/{reservationId}/pay` | Idempotent simulated payment & booking confirmation (`200` / `402` / `403` / `409` / `410`) |
| `GET` | `/api/bookings` | Confirmed bookings with customer snapshot & QR SVG for current `X-Session-Id` |
| `GET` | `/api/bookings/{bookingId}/ticket` | Ownership-protected PDF download (`application/pdf`, `SeatSync-Ticket-{Ref}.pdf`) |
| `GET` | `/api/system/status` | Live seat, reservation, booking & payment counts (no customer PII) |

---

## 8. Customer Details, PDF Ticket, QR Code & WhatsApp Workflows

- **Customer Validation (`CustomerValidator.cs`)**: Validates non-empty Full Name (including spaces, hyphens, apostrophes, Unicode), Email format, Country Code (`+91` default), and Mobile digits (10 digits for `+91`, 7–15 international digits), normalizing to E.164 (`+919876543210`) and masking (`+91 ******3210`) for shareable tickets.
- **QR Code (`QRCoder`)**: Generates genuine ISO/IEC 18004 SVG (for UI) and PNG (for PDF) encoding **only** the non-sensitive booking/ticket reference (`SS-XXXXXXXX` / `SS-XXXXXXXX-A1`). No phone, email, or auth token is embedded.
- **PDF Ticket (`QuestPDF`)**: `GET /api/bookings/{bookingId}/ticket` validates `X-Session-Id` ownership (`403` for non-owners) and renders an A4 print-ready Digital Admission Pass containing booking summary, masked customer phone, payment status, and individual seat pass cards with unique ticket references and QR codes. Uses unambiguous `INR X,XXX` formatting so zero missing-glyph boxes occur across OS fonts.
- **WhatsApp Sharing (`whatsapp.js`)**: Prepares a pre-formatted, URL-encoded confirmation message and opens `https://wa.me/{normalizedDigits}?text=...` for the user to review and send. SeatSync never claims delivery or sends automated messages; production automated WhatsApp delivery requires the official **WhatsApp Business Platform API** with template approval and explicit opt-in consent.

---

## 9. Security Considerations

- **Ownership Enforcement**: Reservations, customer updates, payments, booking history, and PDF ticket downloads all enforce `SessionId == X-Session-Id` (`403 Forbidden` otherwise).
- **Zero PII Leakage**: Public endpoints (`/api/events/{id}/seats`, `/api/system/status`), QR codes, and application logs never expose customer names, emails, or phone numbers.
- **Server-Side Authority**: Seat prices (`PriceInPaise`), totals, hold expiration, and idempotency checks are computed strictly on the server inside serialized `BEGIN IMMEDIATE` transactions with parameterized SQL.

---

## 10. Automated Testing & Observed Results

Run the full automated suite (uses isolated temporary SQLite databases via `WebApplicationFactory<Program>`):
```powershell
cd seat-sync
dotnet test tests/SeatSync.Tests.csproj --verbosity normal
```

### Observed Test Results
Executed `dotnet test "d:\Digital Wallet\seat-sync\tests\SeatSync.Tests.csproj" --no-restore --verbosity normal`:
- **Total tests**: 21
- **Passed**: 21
- **Failed**: 0
- **Skipped**: 0
- **Total test execution time**: 8.3558 seconds

Test coverage includes:
- `T01`–`T06`: 80-seat seeding, single/multi-seat holds, `409 Conflict` contention, **20 parallel requests for 1 seat** (1 winner, 19 conflicts), and zero partial holds.
- `T07`–`T09`, `T16`, `T17`: Background & request-time hold expiration, `410 Gone` on expired payment, stale cleanup safety, and payment-vs-expiry race safety.
- `T10`–`T15`, `T18`–`T20`: Idempotent payment replay, **10 parallel payment requests creating 1 booking**, `403` cross-session rejection, cancellation release, `402` failure rollback, server-side pricing integrity, and persistence across reload.
- `T21`–`T24`: Customer validation & E.164 normalization/masking, multi-seat PDF generation (`%PDF-`, `application/pdf`, `403` ownership check on `/ticket`), QR SVG & zero-PII public endpoint check, and legacy booking migration compatibility.

---

## 11. Demonstrating Concurrent Booking & Expiration

1. **Two-Browser Demo**: Open `http://localhost:5173` in two windows (normal + Incognito, or click **New User**). Select the same seat (`B2`) and click **Reserve Seats** simultaneously—only one proceeds to Checkout; the other receives `409 Conflict`.
2. **CLI Race Demo**: Copy the reproducible 5-job PowerShell command directly from the **System Status** page.
3. **Hold Expiration**: Reserve a seat and wait for the 120s countdown (or lower `HoldDurationSeconds` in `backend/appsettings.json`) to hit `00:00`—checkout disables payment and releases the seat.

---

## 12. Production System Design: 50,000 Seats and 500,000 Users in 10 Minutes

> **MVP vs. Production Distinction**: The local SeatSync MVP uses a single ASP.NET Core instance, SQLite (which serializes writes to one writer at a time), `X-Session-Id` demo tokens, and 2.5-second HTTP polling. It has been verified with 20-way parallel concurrency tests locally, **not** load-tested at 500,000 concurrent users. Scaling to 50,000 seats and 500,000 users in 10 minutes requires the distributed architecture below:

1. **Traffic Management & Shock Absorption**
   500,000 users arriving within 600 seconds averages ~833 arrivals/second, with real-world on-sale bursts spiking 5×–20× higher (4,000–16,000+ req/s) due to refreshes and retries. Terminate TLS at a global **CDN / WAF**, enforce per-IP and per-user **rate limiting**, serve static assets and event metadata from edge caches, and place a **virtual waiting room / token-bucket queue** in front of booking endpoints so admission matches database write capacity.

2. **Horizontally Scalable Stateless Services**
   Deploy multiple stateless ASP.NET Core booking API containers behind an L7 load balancer (Kubernetes HPA / ECS autoscaling). Replace the local `X-Session-Id` demo header with centralized **JWT/OAuth2 authentication** and store shared state in managed external data stores.

3. **Strong Inventory Consistency**
   Replace SQLite with **PostgreSQL** (primary + read replicas, partitioned by `EventId`). Keep authoritative seat status in PostgreSQL and perform holds inside short transactions using **row-level locking (`SELECT ... FOR UPDATE SKIP LOCKED` or conditional `UPDATE ... WHERE status = 'AVAILABLE'`)**, indexed inventory `(event_id, status)`, and a database-level **`UNIQUE (event_id, seat_id)`** constraint on `BookingSeats`.

4. **Expiring Reservations at Scale**
   Generate authoritative `ExpiresAt` timestamps on the server and run horizontally scalable **distributed expiration workers** (`FOR UPDATE SKIP LOCKED`) alongside request-time expiry checks. **Redis** can accelerate seat-map read caching and TTL notifications, while PostgreSQL remains the single source of truth for seat ownership.

5. **Reliable Payments & Uncertain Outcomes**
   Integrate with a payment gateway using deterministic **idempotency keys**, an explicit **payment state machine** (`INITIATED → AUTHORIZED → CAPTURED / FAILED / REFUNDED`), two-step **authorization and capture**, **webhook deduplication**, and the **Transactional Outbox pattern**. Trigger automated **compensating refunds** if an external capture completes after reservation expiry—never oversell seats.

6. **Live Availability & Observability**
   Replace 2.5s polling with **SignalR / WebSockets** backed by a **Redis Pub/Sub backplane** broadcasting compact delta updates (changed `seatId` + `status` patches). Instrument with **OpenTelemetry** tracing, structured logs, Prometheus/Grafana alerts on `409` spike rates and DB lock wait times, and staged **k6 / Locust load tests** prior to launch.

---

## 13. Known Limitations & Future Improvements

- **Demo Session Auth**: Uses `localStorage` `X-Session-Id` tokens with server-side ownership validation for convenient demonstration (not production JWT/OAuth login).
- **Simulated Payments & WhatsApp**: Payments are local simulations; WhatsApp sharing opens a pre-filled user-reviewed draft rather than automated WhatsApp Business API delivery.
- **Polling vs. Push**: Uses 2.5s HTTP polling rather than SignalR for MVP simplicity.
- **Automated Browser Screenshots**: Chrome remote debugging (`DevToolsActivePort`) was unavailable in the local verification environment, so live browser visual verification should be run manually at `http://localhost:5173`.
