# Birchwood Foods IT Help Desk

An internal IT service desk for Birchwood Foods: an employee portal (submit tickets, service requests such as the IT Personnel Change Form, track and close tickets) and an IT Desk (queue, assignment, incidents, approvals, SLAs, administration).

It runs on the company's own Windows Server (IIS) with a SQL Server database and Microsoft 365 sign-in.

> [!NOTE]
> **Public preview:** https://henersy.github.io/birchwood-ticketing/ shows the app's screens, **empty**: no people, tickets or company data, and it isn't connected to any server. Choose the Employee, Technician or Administrator view. Anything typed there stays in that browser tab and is gone when the tab closes. Never enter real company information into it.

## What's here

| Folder | What it is |
|---|---|
| [`server/`](server/) | ASP.NET Core 10 API, Entity Framework Core and SQL Server, Microsoft Entra ID sign-in, server-side permissions, audit trail, real-time updates |
| [`server/scripts/sql/`](server/scripts/sql/) | Database setup scripts: `create-database.sql`, `schema.sql`, `app-permissions.sql` |
| [`web/`](web/) | React + TypeScript web app (employee portal and IT Desk). `npm run build` puts it inside the API, so both run as one IIS site |
| Repository root (`index.html`, `404.html`, `assets/`, `logo.png`, `.nojekyll`) | The built public preview that GitHub Pages serves. Generated: don't edit by hand |
| [`docs/`](docs/README.md) | Architecture, database schema, security model, deployment guides, test results and phase reports. Opens as an Obsidian vault |

## Getting started

- **Connect it to the company database:** [Connect the database](docs/deployment/connect-database.md), then [IIS deployment](docs/deployment/iis-deployment.md) and [Entra ID app registration](docs/deployment/entra-id-app-registration.md).
- **Work on it on a developer PC** (fictional data only): [Development setup](docs/deployment/development-setup.md).

No server names, connection strings or passwords are stored in this repository; they are set on the server.

## Updating the public preview

From `web/`, run `npm run build:demo`, check it with `npx playwright test -c playwright.demo.config.ts`, then copy the contents of `web/dist-demo/` to the repository root and commit.

## Earlier versions

- Version 1 (single page, browser storage): branch `backup/v1.0-localstorage`
- Version 2 (Submit a Ticket and IT Desk pages, browser storage): branch `backup/v2-localstorage`
