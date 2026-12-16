# Birchwood Foods IT Help Desk

An internal IT service desk for Birchwood Foods: an employee portal (submit tickets, service requests such as the IT Personnel Change Form, track and close tickets) and an IT Desk (queue, assignment, incidents, approvals, SLAs, administration).

> [!NOTE]
> **The public site is a demonstration.** https://henersy.github.io/birchwood-ticketing/ runs entirely in your browser with fictional people and tickets, and never talks to a server. Never enter real company information into it.

## What's here

| Folder | What it is |
|---|---|
| [`server/`](server/) | ASP.NET Core 10 API, Entity Framework Core and SQL Server, Microsoft Entra ID sign-in, server-side permissions, audit trail, real-time updates |
| [`web/`](web/) | React + TypeScript web app (employee portal and IT Desk), and the browser-only demo build |
| [`docs/`](docs/README.md) | Architecture, database schema, security model, deployment guides (IIS, SQL Server, Entra ID), test results and phase reports. Opens as an Obsidian vault |
| Repository root (`index.html`, `404.html`, `assets/`, `logo.png`) | The built public demo that GitHub Pages serves. Generated: don't edit by hand |

Start with the [Phase 3 report](docs/status/phase-3-report.md) and the [development setup](docs/deployment/development-setup.md).

## Updating the public demo

From `web/`, run `npm run build:demo`, then copy the contents of `web/dist-demo/` to the repository root (and to the `gh-pages` branch, if Pages is set to that branch) and commit.

## Earlier versions

- Version 1 (single page, browser storage): branch `backup/v1.0-localstorage`
- Version 2 (Submit a Ticket and IT Desk pages, browser storage): branch `backup/v2-localstorage`
