# Clubhouse

A full-stack coding-club booking demo. Staff can publish sessions, visitors can book or cancel a place, and the dashboard shows the current availability. Built with React, TypeScript, ASP.NET Core, and PostgreSQL.

## Run locally

Install the .NET 10 SDK, Node.js 22.12+ (or Node.js 24), and Docker with Compose. Open a terminal in this directory.

```bash
docker compose up -d --wait
```

Start the API in the first terminal. These settings use the local Compose database and load four fictional sessions on the first start.

```bash
export ConnectionStrings__Clubhouse='Host=127.0.0.1;Port=5432;Database=clubhouse;Username=clubhouse;Password=clubhouse_local'
export StaffCode='local-clubhouse'
export SeedDemo=true
dotnet run --project server --urls http://localhost:5080
```

On Windows PowerShell, use these commands instead of the preceding block.

```powershell
$env:ConnectionStrings__Clubhouse = 'Host=127.0.0.1;Port=5432;Database=clubhouse;Username=clubhouse;Password=clubhouse_local'
$env:StaffCode = 'local-clubhouse'
$env:SeedDemo = 'true'
dotnet run --project server --urls http://localhost:5080
```

In a second terminal, start the web app.

```bash
cd web
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). In **Staff dashboard**, publish a session using the staff access code you configured. Open **Explore**, book a place, and go back to the dashboard to see the booking count. In **My bookings**, cancel the place to release it.

## Integration test

Run this from the project root while the API is running against a development database. It creates a one-place session and sends two booking requests concurrently. It verifies that exactly one succeeds, the other receives HTTP 409, and cancelling the successful booking restores the place. It also verifies that an invalid staff code cannot publish a session.

```bash
CLUBHOUSE_TEST_STAFF_CODE=local-clubhouse node --test tests/api.test.mjs
```

On PowerShell, set `$env:CLUBHOUSE_TEST_STAFF_CODE = 'local-clubhouse'` before running the Node command. Each run adds a test session to the development database. To stop the database, run `docker compose down` from the project root. The volume retains records between runs.

## How capacity stays consistent

The API takes a PostgreSQL row lock on the session inside a transaction. After acquiring the lock, it reads the count of committed bookings and inserts the booking only if a place is available. Cancellation takes the same lock. A second booking request for the last place waits for the first transaction and then sees the updated availability.

The staff code protects publishing in this demo. Visitors book without an account. The browser stores a randomly generated booking receipt that authorises cancellation, and the app collects no personal information. An account-based release would replace the demo access code and browser receipts with authenticated users and staff roles.
