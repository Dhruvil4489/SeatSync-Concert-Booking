# SeatSync — Real-Time Concert Ticket Booking Platform

**Your Seat. Your Moment.**

SeatSync is a full-stack, concurrency-safe concert ticket booking platform built with **ASP.NET Core 8 Minimal Web API (C#)**, **SQLite (`Microsoft.Data.Sqlite`)**, and **React 18 + Vite + Tailwind CSS**. It prevents double-booking under simultaneous contention, enforces atomic all-or-nothing multi-seat holds, expires unpaid reservations automatically, and processes simulated payments with strict idempotency.

---

## 1. Original Problem & Objectives

When tickets for a high-demand concert go on sale, thousands of users attempt to book the best seats at the exact same moment:

- Users select seats and receive a temporary hold while completing payment.
- Unpaid holds must expire automatically so seats return to sale.
- **No seat can ever be sold to two people.**
- **No user can be charged for a seat they do not receive.**

### Core Engineering Objectives
1. Correctness enforced by **atomic SQLite database transactions and constraints**—never by frontend state or in-memory locks alone.
2. **All-or-nothing multi-seat reservations** (a failure on one seat leaves zero partial holds).
3. **Automatic hold expiration** via both a background cleanup worker and request-time enforcement.
4. **Idempotent simulated payment processing** with server-side authoritative pricing.
5. Comprehensive **automated integration and concurrency tests** plus a clear path from local SQLite MVP to production scale.

---

## 2. Implemented Features

- **Concert Dashboard (`Neon Nights Music Festival`)**: Hero showcase with event date, venue, starting price (`₹799`), live available seat count (`80` total seats), and smooth jump to the seat map.
- **Interactive 80-Seat Arena Map**:
  - **VIP** (Rows A–B): `₹2,499` (20 seats)
  - **Premium** (Rows C–E): `₹1,499` (30 seats)
  - **Standard** (Rows F–H): `₹799` (30 seats)
  - Visual distinction for **Available**, **Selected**, **Held by You**, **Held by Other**, and **Sold** seats with accessible labels and keyboard navigation.
  - Configurable maximum of **6 seats per reservation**.
- **Live Availability Polling**: Polls `GET /api/events/{eventId}/seats` every 2.5 seconds with overlap protection and immediate refresh after reservation, cancellation, payment, or `409 Conflict`.
- **Checkout & Countdown**:
  - Server-synchronized **120-second** countdown timer (`ExpiresAtUtc` vs `ServerTimeUtc`).
  - Simulated payment methods (`Simulated UPI Instant Pay`, `Simulated Demo Card`) with zero real card/bank collection.
  - Optional **"Simulate declined payment"** toggle to demonstrate rollback safety while keeping the hold active for retry.
  - **Cancel Reservation** action to release held seats immediately.
- **Booking Confirmation & Printable Digital Pass**:
  - Unique booking reference (`SS-XXXXXXXX`), booking metadata, and a printable ticket layout with a deterministic QR badge encoding **only** the non-sensitive booking reference (clearly marked as demo-only).
- **Persistent My Bookings History**: Survives page reloads via persistent demo session IDs (`X-Session-Id`) stored in `localStorage` and persisted in SQLite.
- **Developer System Status Panel**: Live database counts (`Available`, `Held`, `Sold`, `Active Holds`, `Expired Holds`, `Confirmed Bookings`) plus instructions for live two-session concurrency demos.

---

## 3. Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite, JavaScript, Tailwind CSS, Lucide React, Native Fetch API |
| **Backend** | ASP.NET Core 8 Minimal Web API (C#), `BackgroundService` (`PeriodicTimer`) |
| **Database** | SQLite via `Microsoft.Data.Sqlite` (WAL mode, `PRAGMA foreign_keys = ON`, `BEGIN IMMEDIATE`) |
| **Testing** | xUnit, `Microsoft.AspNetCore.Mvc.Testing` (`WebApplicationFactory<Program>`), parallel `HttpClient` requests |

---

## 4. Project Architecture

```mermaid
flowchart LR
    U1["Browser Session A (React + Vite)"] -->|"HTTP + X-Session-Id"| API["ASP.NET Core Minimal API"]
    U2["Browser Session B (React + Vite)"] -->|"HTTP + X-Session-Id"| API
    API --> SVC["BookingService (Atomic Transactions & Idempotency)"]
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
│   │   └── ReservationOptions.cs
│   ├── appsettings.json
│   ├── Program.cs
│   └── SeatSync.Api.csproj
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── BookingSummary.jsx
│   │   │   ├── DemoStatusPanel.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── PrintableTicket.jsx
│   │   │   ├── SeatLegend.jsx
│   │   │   └── SeatMap.jsx
│   │   ├── hooks/
│   │   │   ├── useCountdown.js
│   │   │   └── useEventSeats.js
│   │   ├── pages/
│   │   │   ├── CheckoutPage.jsx
│   │   │   ├── ConfirmationPage.jsx
│   │   │   ├── DashboardPage.jsx
│   │   │   └── MyBookingsPage.jsx
│   │   ├── services/
│   │   │   └── api.js
│   │   ├── styles/
│   │   │   └── index.css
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

## 5. Database Schema Overview

All currency values are stored as **integer minor units (paise)** to prevent floating-point rounding bugs, and all timestamps are stored as fixed-width **UTC ISO-8601 strings** (`yyyy-MM-ddTHH:mm:ss.fffZ`). SQLite foreign key enforcement (`PRAGMA foreign_keys = ON`) is enabled on every connection.

- **`Sessions`**: `(Id PK, DisplayName, CreatedAt)` — independent demo user sessions.
- **`Events`**: `(Id PK, Name, Venue, EventDate, Description)` — seeded concert metadata.
- **`Seats`**: `(Id PK, EventId FK, SeatNumber, RowNumber, Section, PriceInPaise, Status, HoldId FK)`
  - `CHECK (Status IN ('AVAILABLE', 'HELD', 'SOLD'))`
  - `UNIQUE (EventId, SeatNumber)`
  - Indexes on `(EventId, Status)` and `(HoldId)`.
- **`Reservations`**: `(Id PK, SessionId FK, EventId FK, Status, CreatedAt, ExpiresAt, TotalAmountInPaise)`
  - `CHECK (Status IN ('ACTIVE', 'CONFIRMED', 'EXPIRED', 'CANCELLED'))`
  - Indexes on `(Status, ExpiresAt)` and `(SessionId)`.
- **`ReservationSeats`**: `(ReservationId FK, SeatId FK, PriceInPaise, PRIMARY KEY (ReservationId, SeatId))`
- **`Bookings`**: `(Id PK, ReservationId UNIQUE FK, SessionId FK, EventId FK, TotalAmountInPaise, BookingReference UNIQUE, CreatedAt)`
  - `ReservationId UNIQUE` guarantees at most one booking per reservation.
- **`BookingSeats`**: `(BookingId FK, EventId FK, SeatId FK, PRIMARY KEY (BookingId, SeatId), UNIQUE (EventId, SeatId))`
  - `UNIQUE (EventId, SeatId)` enforces at the database level that a seat can never appear in two confirmed bookings.
- **`Payments`**: `(Id PK, BookingId FK NULL, ReservationId FK, SessionId FK, IdempotencyKey, RequestHash, AmountInPaise, Status, FailureReason, CreatedAt)`
  - `UNIQUE (SessionId, IdempotencyKey)` scopes idempotency keys per user session.
  - Partial unique index `IX_Payments_Reservation_Succeeded ON Payments(ReservationId) WHERE Status = 'SUCCEEDED'` allows failed retry attempts while guaranteeing at most one successful payment per reservation.

---

## 6. Prerequisites & Quick Start

### Prerequisites
- **.NET 8 SDK** (`8.0.x`)
- **Node.js** (`v20+` or `v24.x`) and **npm** (`v10+`)

*(Note: If `.NET 8 SDK` was installed via `dotnet-install.ps1` into `%LOCALAPPDATA%\Microsoft\dotnet`, invoke `& "$env:LOCALAPPDATA\Microsoft\dotnet\dotnet.exe"` or add that folder to `PATH`.)*

### 1. Clone & Start the Backend
```powershell
git clone <YOUR_GITHUB_REPO_URL>
cd seat-sync/backend
dotnet restore
dotnet run --urls "http://localhost:5000"
```

### 2. Install & Run the Frontend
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

*(Vite proxies `/api/*` requests to `http://localhost:5000`, and the backend also enables CORS for `http://localhost:5173`.)*

---

## 7. API Endpoints & Examples

All user-scoped endpoints require the `X-Session-Id` header (8–128 alphanumeric/`-`/`_` characters).

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check and server UTC time |
| `GET` | `/api/events` | List events with live available seat counts |
| `GET` | `/api/events/{eventId}/seats` | Seat map, pricing, status, and `heldByCurrentUser` |
| `POST` | `/api/reservations` | Atomically hold 1–6 seats for 120 seconds (`201` / `409`) |
| `GET` | `/api/reservations/{reservationId}` | Ownership-validated reservation details (`200` / `403` / `404`) |
| `DELETE` | `/api/reservations/{reservationId}` | Cancel active reservation and release seats (`200` / `409` / `410`) |
| `POST` | `/api/reservations/{reservationId}/pay` | Idempotent simulated payment & booking confirmation (`200` / `402` / `403` / `409` / `410`) |
| `GET` | `/api/bookings` | Confirmed bookings for current `X-Session-Id` |
| `GET` | `/api/system/status` | Live seat & reservation counts |

### Example Requests (PowerShell)

**Reserve seats:**
```powershell
$headers = @{ "X-Session-Id" = "demo-user-1001" }
Invoke-RestMethod -Uri "http://localhost:5000/api/reservations" -Method Post -Headers $headers -ContentType "application/json" -Body '{"eventId":"neon-nights-2026","seatIds":["neon-nights-2026-A1","neon-nights-2026-A2"]}'
```

**Pay with idempotency key:**
```powershell
Invoke-RestMethod -Uri "http://localhost:5000/api/reservations/<RESERVATION_ID>/pay" -Method Post -Headers $headers -ContentType "application/json" -Body '{"idempotencyKey":"idem-demo-0001","paymentMethod":"Simulated UPI Instant Pay","simulateFailure":false}'
```

---

## 8. Critical Booking Mechanics

### Reservation & Payment Lifecycle
- **Seat States**: `AVAILABLE → HELD → SOLD`, with `HELD → AVAILABLE` on expiration or cancellation. `SOLD` is terminal.
- **Reservation States**: `ACTIVE → CONFIRMED`, `ACTIVE → EXPIRED`, or `ACTIVE → CANCELLED`. Terminal states are immutable.

### Concurrency Control
1. Every write operation opens a SQLite connection configured with **WAL mode** (`PRAGMA journal_mode = WAL`) and **`PRAGMA busy_timeout = 5000`**.
2. Transactions begin with **`BEGIN IMMEDIATE`**, acquiring SQLite's write lock up front rather than upgrading mid-transaction (preventing `SQLITE_BUSY` upgrade deadlocks).
3. Transient `SQLITE_BUSY` / `SQLITE_LOCKED` contention uses a bounded jittered retry loop (business conflicts like `409` are never retried).
4. Inside the transaction, `BookingService` expires overdue holds, verifies all requested seats are `AVAILABLE`, and executes a conditional `UPDATE Seats SET Status = 'HELD', HoldId = @holdId WHERE EventId = @eventId AND Status = 'AVAILABLE' AND Id IN (...)`, asserting `updatedRows == requestedSeats.Count`. Any mismatch rolls back the entire transaction—zero partial holds.

### Automatic Expiration
- `ReservationExpiryWorker` runs every 5 seconds to transition `ACTIVE` reservations whose `ExpiresAt <= nowUtc` to `EXPIRED`, releasing **only** seats still matching `WHERE HoldId = @resId AND Status = 'HELD'`. This guarantees stale cleanup can never release a newer hold or a `SOLD` seat.
- Expiration is also enforced synchronously inside availability queries, reservation creation, cancellation, and payment transactions so correctness never relies solely on background timer cadence.

### Payment Idempotency & Simulated Payment Safety
- Every payment request supplies an `IdempotencyKey` scoped to `(SessionId, IdempotencyKey)` and hashed with `(SessionId, ReservationId, SimulateFailure)`.
- Repeating the exact same request returns the existing confirmed `BookingDto` (`idempotentReplay: true`) without creating duplicate bookings or payments.
- Reusing an idempotency key with different parameters returns `409 Conflict`.
- Submitting a *new* idempotency key for an already `CONFIRMED` reservation returns `409 Conflict`.
- Simulated payment failures insert a `FAILED` payment record without creating a booking or marking seats `SOLD`, leaving the hold intact until expiry so the user can retry.
- **Production difference**: Real payment gateways use asynchronous external authorization + capture, webhook signature verification and deduplication, transactional outbox messaging, and automated reconciliation/refunds if an external capture completes after local reservation expiry.

---

## 9. Automated Testing & Observed Results

The automated integration test suite in `tests/BookingIntegrationTests.cs` spins up the real ASP.NET Core application via `WebApplicationFactory<Program>` against isolated temporary SQLite databases and verifies both HTTP responses and persisted SQLite state.

### Run Automated Tests
```powershell
cd seat-sync
dotnet test tests/SeatSync.Tests.csproj --verbosity normal
```

### Observed Test Results
Executed `dotnet test tests/SeatSync.Tests.csproj --no-restore --verbosity normal`:
- **Total tests**: 17 test methods covering all 20 assessment scenarios plus extra validation edge cases
- **Passed**: 17
- **Failed**: 0
- **Total test execution time**: 8.5195 seconds

Covered scenarios include:
- `T01`: 80 seeded seats across VIP (`₹2,499`), Premium (`₹1,499`), and Standard (`₹799`).
- `T02`–`T04`: Single/multi-seat atomic holds and `409 Conflict` against second users.
- `T05`: **20 simultaneous reservation requests** from 20 separate users for the same seat → exactly **1** returns `201 Created`, **19** return `409 Conflict`, and DB holds **1** active reservation.
- `T06`: Unsuccessful multi-seat hold leaves zero partial holds.
- `T07`–`T09`: Automatic expiration releases seats and rejects expired payment with `410 Gone`.
- `T10`–`T14`, `T18`: Atomic payment → `SOLD` transition, idempotent replay, 10 parallel payment requests creating only 1 booking, `403 Forbidden` cross-session access rejection, `409` on sold seats, and `402` simulated failure rollback.
- `T15`–`T17`: Cancellation seat release, stale cleanup protection against newer holds, and payment-vs-expiry race resolution.
- `T19`–`T20`: Server-side price integrity and booking persistence across session reload.

---

## 10. Demonstrating Concurrent Booking & Expiration

### Two-User Concurrent Hold Demo (UI)
1. Open `http://localhost:5173` in a normal browser window (Session A).
2. Open `http://localhost:5173` in an Incognito/Private window (Session B) — or click **New User** in the navbar after inspecting Session A.
3. Click the same available seat (e.g., `B1`) in both windows and click **Reserve Seats** simultaneously.
4. Only one window proceeds to Checkout; the other displays a `409 Conflict` alert and refreshes the seat map showing `B1` as **Held by Other**.

### Parallel CLI Race Demo (PowerShell)
```powershell
$jobs = 1..5 | ForEach-Object {
  Start-Job -ScriptBlock {
    param($i)
    $h = @{ "X-Session-Id" = "race-user-$i-0001" }
    try {
      $r = Invoke-RestMethod -Uri "http://localhost:5000/api/reservations" -Method Post -Headers $h -ContentType "application/json" -Body '{"eventId":"neon-nights-2026","seatIds":["neon-nights-2026-D5"]}'
      "User $i -> 201 CREATED ($($r.id))"
    } catch {
      "User $i -> CONFLICT/ERROR ($($_.Exception.Response.StatusCode.value__))"
    }
  } -ArgumentList $_
}
$jobs | Wait-Job | Receive-Job
$jobs | Remove-Job
```

### Automatic Hold Expiration Demo
- Default hold duration in `backend/appsettings.json` is `120` seconds (`HoldDurationSeconds: 120`).
- Reserve a seat, wait on Checkout until the countdown reaches `00:00` (or set `HoldDurationSeconds` to `15` in `appsettings.json` for a faster live demo), and observe `Pay Now` disable while the seat returns to `AVAILABLE` for all users.

---

## 11. Production System Design: 50,000 Seats and 500,000 Users in 10 Minutes

> **MVP vs. Production Distinction**: The local SeatSync MVP uses a single ASP.NET Core instance, SQLite (which serializes writes to one writer at a time), `X-Session-Id` demo tokens, and 2.5-second HTTP polling. It has been verified with 20-way parallel concurrency tests locally, **not** load-tested at 500,000 concurrent users. Scaling to 50,000 seats and 500,000 users in 10 minutes requires the distributed architecture below:

1. **Traffic Management & Shock Absorption**
   500,000 users arriving within 600 seconds averages ~833 arrivals/second, with real-world on-sale bursts easily spiking 5×–20× higher (4,000–16,000+ req/s) when amplified by seat-map refreshes and retries. Terminate TLS at a global **CDN / WAF**, enforce per-IP and per-user **rate limiting**, serve static React assets and read-heavy event metadata from edge caches, and place a **virtual waiting room / token-bucket queue** in front of the seat-selection endpoints so admission into the booking funnel matches database write capacity instead of overwhelming it.

2. **Horizontally Scalable Stateless Services**
   Deploy multiple stateless ASP.NET Core booking API containers behind an L7 load balancer (Kubernetes HPA / ECS autoscaling). Replace the local `X-Session-Id` demo header with centralized **JWT/OAuth2 authentication** and store shared state exclusively in external managed data stores so any API instance can handle any request seamlessly.

3. **Strong Inventory Consistency**
   Replace SQLite with **PostgreSQL** (primary + read replicas, partitioned by `EventId` / `ShowId`). Keep the authoritative seat status in PostgreSQL and perform holds inside short transactions using **row-level locking (`SELECT ... FOR UPDATE SKIP LOCKED` or conditional `UPDATE ... WHERE status = 'AVAILABLE'`)**, indexed inventory `(event_id, status)`, and a database-level **`UNIQUE (event_id, seat_id)`** constraint on `BookingSeats` as the unbreakable last line of defense against double-selling.

4. **Expiring Reservations at Scale**
   Generate authoritative `ExpiresAt` timestamps on the server and run horizontally scalable **distributed expiration workers** (claiming batches with `FOR UPDATE SKIP LOCKED`) alongside request-time expiry checks. **Redis** can accelerate seat-map read caching and publish TTL expiry notifications, but PostgreSQL transactions must remain the single source of truth for seat ownership so cache eviction or clock skew can never create split-brain holds.

5. **Reliable Payments & Uncertain Outcomes**
   Integrate with a payment gateway using deterministic **idempotency keys**, an explicit **payment state machine** (`INITIATED → AUTHORIZED → CAPTURED / FAILED / REFUNDED`), two-step **authorization and capture**, **webhook deduplication**, and the **Transactional Outbox pattern** to reliably publish booking events. If a gateway capture succeeds after a reservation has already expired and been re-sold, trigger an automated **compensating refund** and notify the user—never oversell the seat.

6. **Live Availability & Observability**
   Replace 2.5s polling with **SignalR / WebSockets** backed by a **Redis Pub/Sub backplane** broadcasting compact delta updates (only changed `seatId` + `status` patches rather than full 50,000-seat payloads). Instrument the stack with **OpenTelemetry** distributed tracing, structured logs, Prometheus/Grafana dashboards, alerts on `409` spike rates, DB lock wait times, and expiry backlog, and execute staged **k6 / Locust load tests** before launch to validate p99 latency and zero inventory drift under peak burst.

---

## 12. Design Assumptions, Limitations & Future Improvements

- **Demo Session Identity**: Uses client-generated `localStorage` session IDs (`X-Session-Id`) with server-side ownership checks for convenient zero-login demonstration; **not production authentication**.
- **Simulated Payments**: Local payment endpoint simulates success/decline without external PSP integration or real credentials.
- **Polling vs. Push**: Seat map uses 2.5s polling (with overlap prevention and immediate post-action refresh) rather than SignalR for MVP simplicity.
- **Single-Event Seed**: Seeded with one concert (`Neon Nights Music Festival`, 80 seats) to keep evaluation focused.
- **Future Improvements**: JWT authentication, SignalR real-time deltas, PostgreSQL + Redis adapter, multi-event catalog, and automated Playwright/k6 E2E & load suites.
