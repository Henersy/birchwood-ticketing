---
title: Known issues and remaining work
date: 2026-12-11
tags: [status, backlog]
---

# Known issues and remaining work

## Known issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| 1 | The GitHub Pages site still runs version 1 (browser-only) | The demo doesn't show the new backend | Phase 2: rebuild the portals on the API, with a fictional "demo mode" for Pages |
| 2 | When the SLA monitor marks a ticket (warning or escalation), a technician saving that ticket at the same moment gets a 409 and must reload | Rare and visible; nothing is lost | Move SLA markers to a separate table if it happens in practice |
| 3 | SLA targets count calendar time (24/7) | Office-only P4 requests can show overdue over weekends | Add business-hours calendars if IT wants them |
| 4 | Uploads aren't virus-scanned by the app | Relies on server antivirus | Connect `IAttachmentScanner` to the company's product (Phase 8) |
| 5 | Search uses SQL `LIKE` | Fine at this scale (tens of thousands of tickets) | Full-text index if it slows down |
| 6 | Entra groups claim is omitted for users in more than about 200 groups | Group-based roles wouldn't apply to them | Use app-role assignment (recommended in the Entra guide) |
| 7 | Time zone defaults to `America/Chicago` (placeholder) | "Resolved today" uses the wrong day boundary if it's not the company's zone | Set `HelpDesk__TimeZone` at deployment |
| 8 | IIS upload size limit must be set in `web.config` | Without it IIS allows about 28.6 MB (the app still enforces 10 MB) | Documented in [IIS deployment](../deployment/iis-deployment.md) |
| 9 | The repository is public | Fine for code, but production work should be private | Move production development to a private repository before go-live |

## Remaining work by phase

See [Roadmap](../project/roadmap.md). Main items not in Phase 1:
- **Front end:** employee portal and IT Desk on the API, responsive design, dev sign-in picker, MSAL.js.
- **IT features:** saved filters, related tickets, duplicate detection, export, auto-refresh, critical banner.
- **Application settings screen**, reports, knowledge base, asset screens.
- **Integrations** (Microsoft Graph email, Teams alerts, shared mailbox, AD/Entra/Intune read-only sync). These need approval.

Related: [Phase 1 report](phase-1-report.md), [Test results](test-results.md)
