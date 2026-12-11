---
title: Development setup
date: 2026-12-11
tags: [deployment, development]
---

# Development setup

Uses fictional data only (`@birchwood-demo.test`). Never point a development machine at a production database.

## Prerequisites

- .NET 10 SDK (`dotnet --version` shows 10.0.x).
- SQL Server 2022 Developer or Express edition, LocalDB, **or** Docker:

```bash
docker run -d --name bw-sql -e ACCEPT_EULA=Y -e MSSQL_PID=Developer -e "MSSQL_SA_PASSWORD=<choose-a-strong-password>" -p 14333:1433 mcr.microsoft.com/mssql/server:2022-latest
```

## Configure the connection string (kept out of the repository)

```bash
cd server/src/Birchwood.HelpDesk.Api
```

```bash
dotnet user-secrets set "ConnectionStrings:HelpDesk" "Server=localhost,14333;Database=BirchwoodHelpDesk_Dev;User Id=sa;Password=<your-password>;TrustServerCertificate=true;Encrypt=true"
```

On Windows with a local SQL Server, use Windows authentication instead: `Server=localhost;Database=BirchwoodHelpDesk_Dev;Integrated Security=true;TrustServerCertificate=true`.

## Run

```bash
dotnet run --project server/src/Birchwood.HelpDesk.Api
```

In Development the app applies migrations, seeds fictional data, and enables development sign-in. Open `http://localhost:5114/swagger`. Every request needs the header `X-Dev-User` set to one of the fictional people:

| Email | Role |
|---|---|
| `alex.morgan@birchwood-demo.test` | Administrator |
| `jordan.lee@birchwood-demo.test`, `sam.patel@birchwood-demo.test` | IT Staff |
| `dana.whitfield@birchwood-demo.test`, `chris.romero@birchwood-demo.test`, `taylor.nguyen@birchwood-demo.test` | Requester |

Any other email signs in as a new Requester; add `X-Dev-Name` to set a display name.

## Tests

The integration tests need a SQL Server. Each test group creates and then deletes its own database.

```bash
export BW_TEST_SQL="Server=localhost,14333;User Id=sa;Password=<your-password>;TrustServerCertificate=true;Encrypt=true"
```

```bash
dotnet test server
```

## Web app

Needs Node.js 22 or newer. From `web/`:

```bash
npm ci
```

```bash
npm run dev
```

This serves the app on `http://localhost:5173` and forwards `/api` to the API on port 5114. With development sign-in the app shows a picker of the fictional accounts; any other email signs in as a new Requester.

Other commands:

| Command | What it does |
|---|---|
| `npm run build` | Builds the real app into the API's `wwwroot` (served by the API at the same address) |
| `npm run build:demo` | Builds the GitHub Pages demo into `dist-demo/`: fictional data in the browser, no API calls |
| `npx tsc -b` | Type check |

To fill a local API with realistic fictional tickets (it refuses anything but localhost):

```bash
node server/scripts/dev/seed-sample-tickets.mjs http://localhost:5114
```

## Browser tests (Playwright)

The end-to-end tests drive real browser sessions against the API on port 5114, which serves the built app. Use a separate database (for example `BirchwoodHelpDesk_E2E`) and raise the rate limits for that API only, because the tests act faster than a person:

```bash
export RateLimiting__RequestsPerMinute=5000 RateLimiting__WritesPerMinute=2000 RateLimiting__UploadsPerMinute=500
```

Build with `npm run build`, start the API in Development, then from `web/`:

```bash
npx playwright test
```

This runs the desktop suite plus the layout checks at tablet and phone sizes. To test persistence, stop and restart the API after a full run, then:

```bash
E2E_AFTER_RESTART=1 npx playwright test --project=after-restart
```

The demo build has its own suite, which starts its own preview server:

```bash
npx playwright test -c playwright.demo.config.ts
```

## Database changes

After changing an entity:

```bash
cd server && dotnet tool restore
```

```bash
dotnet ef migrations add <DescriptiveName> -p src/Birchwood.HelpDesk.Api -o Data/Migrations
```

Review the generated migration, then commit it with the code change.

Related: [IIS deployment](iis-deployment.md), [Test results](../status/test-results.md)
