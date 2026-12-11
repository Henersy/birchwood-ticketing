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
