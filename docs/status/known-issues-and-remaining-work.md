---
title: Known issues and remaining work
date: 2026-12-11
tags: [status, backlog]
---

# Known issues and remaining work

## Known issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| 1 | The GitHub Pages site still runs version 2 (browser-only) | The public demo doesn't show the new design | The new demo build (`npm run build:demo`, fictional data, no API) is ready and tested; publish it only with the owner's approval |
| 2 | When the SLA monitor marks a ticket (warning or escalation), a technician saving that ticket at the same moment gets a 409 and must reload | Rare and visible; nothing is lost | Move SLA markers to a separate table if it happens in practice |
| 3 | SLA targets count calendar time (24/7) | Office-only P4 requests can show overdue over weekends | Add business-hours calendars if IT wants them |
| 4 | Upload scanning is off by default | Relies on server antivirus until configured | A fail-closed command-line scanner is built and tested with a test scanner; configure it with the company's product and `Required=true` at deployment (Phase 8). The Defender example is untested |
| 5 | Search uses SQL `LIKE` | Fine at this scale (tens of thousands of tickets) | Full-text index if it slows down |
| 6 | Entra groups claim is omitted for users in more than about 200 groups | Group-based roles wouldn't apply to them | Use app-role assignment (recommended in the Entra guide) |
| 7 | Time zone defaults to `America/Chicago` (placeholder) | "Resolved today" uses the wrong day boundary if it's not the company's zone | Set `HelpDesk__TimeZone` at deployment |
| 8 | IIS upload size limit must be set in `web.config` | Without it IIS allows about 28.6 MB (the app still enforces 10 MB) | Documented in [IIS deployment](../deployment/iis-deployment.md) |
| 9 | The repository is public | Fine for code, but production work should be private | Move production development to a private repository before go-live |
| 10 | Adding an internal note updates the ticket's "last updated" time, which the requester can see | Reveals that IT did something, not what | Keep a separate public "last updated" time (Phase 3) |
| 11 | A database administrator can still change or delete audit entries | The app's own account can't; a DBA account can | Turn on SQL Server Audit or ledger tables at deployment; restrict who has DBA rights |
| 12 | Updates arrive by polling (every 20–60 seconds depending on the screen, only while the tab is visible), not instantly | A change can take up to a minute to appear for others | Fine for this team size; SignalR later if needed |
| 13 | `HEAD /` returns 401 while `GET /` returns 200 | Only affects monitoring tools that use `HEAD` | Monitor `/health` instead; fix in Phase 3 |
| 14 | Sign-in with Microsoft Entra ID has not been tried against a real tenant | Unknown issues may appear at the pilot | Test with a test tenant or the company tenant after approval |
| 15 | Ticket export to CSV is not built | IT can't export from the queue yet | Phase 3 |
| 16 | Only Chromium tested; tablet and phone only as emulated screen sizes | Safari or real-device quirks may exist | Test on real plant devices during the pilot |

## Remaining work by phase

See [Roadmap](../project/roadmap.md). Main items after Phase 2:
- **Phase 3, IT power features:** related tickets, duplicate detection, CSV export, separate public "last updated" time. Saved views, auto-refresh and the critical-incident banner were done in Phase 2.
- **Assets, reports, knowledge base:** placeholder pages exist in the app; the screens come in Phases 5–7.
- **Integrations** (Microsoft Graph email, Teams alerts, shared mailbox, AD/Entra/Intune read-only sync). These need approval.
- **Publishing the new demo** to GitHub Pages and merging to `main`. These need the owner's approval.

Related: [Phase 1 report](phase-1-report.md), [Test results](test-results.md)
