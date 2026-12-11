---
title: Known issues and remaining work
date: 2026-12-11
tags: [status, backlog]
---

# Known issues and remaining work

## Known issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| 1 | GitHub Pages must be pointed at the `gh-pages` branch once (Settings → Pages) | Until then the public site still shows version 2 | One setting for the repository owner; this session can't change Pages settings |
| 2 | When the SLA monitor marks a ticket, a technician saving that ticket at the same moment gets a 409 and must reload | Rare and visible; nothing is lost | Move SLA markers to a separate table if it happens in practice |
| 3 | Upload scanning is off by default | Relies on server antivirus until configured | Fail-closed command-line scanner is built and tested with a test scanner; configure the company's product at deployment |
| 4 | Search and duplicate detection use SQL `LIKE` and word overlap | Fine at this scale; may miss reworded duplicates | Full-text index if needed |
| 5 | Entra groups claim is omitted for users in more than about 200 groups | Group-based roles wouldn't apply to them | Use app-role assignment |
| 6 | Time zone and business hours are placeholders (`America/Chicago`, 07:00–17:00 Mon–Fri, example holidays) | SLA and "resolved today" use those until changed | Admin sets real values; all are labelled demonstration defaults |
| 7 | IIS upload limit and WebSocket feature must be set on the server | Without WebSockets, pages fall back to polling | Documented in [IIS deployment](../deployment/iis-deployment.md) |
| 8 | The repository is public | Fine for code, not for production work | Move production development to a private repository before go-live |
| 9 | A database administrator can still change or delete audit entries | The app's own account can't | SQL Server Audit or ledger tables at deployment |
| 10 | Entra ID sign-in (and the hub with an Entra token) not tried against a real tenant | Unknown issues may appear at the pilot | Test with a test tenant after approval |
| 11 | A deactivated user's open real-time connection isn't closed immediately | It receives only ticket numbers; every API call is refused | Close connections on deactivation (small change) if wanted |
| 12 | Real-time across several web servers needs a SignalR backplane | Single IIS server is fine | Only if the site is ever load-balanced |
| 13 | The npm SignalR client is version 9 against the .NET 10 server | Protocol-compatible and tested; not the newest client | Update when a matching client version is released |
| 14 | One Firefox test step (first page load of a sign-in) needed a retry once in the cross-browser run | Test-environment timing; no app error seen | Watch in future runs |
| 15 | Browsers tested are Chromium, Firefox, WebKit (Safari's engine) and Edge in automation; tablet and phone only as emulated sizes | Real-device quirks may exist | Test on real plant devices during the pilot |
| 16 | Dev mode can't simulate Entra group claims in the browser, so "a local role can't exceed MaxLocalRole" is covered by backend tests only | Low | Re-check with a test tenant |

Fixed in Phase 3: internal notes changing the employee-visible "last updated" time; `HEAD /` returning 401; no CSV export; polling-only updates; Chromium-only testing.

## Remaining work by phase

See [Roadmap](../project/roadmap.md). After Phase 3:
- **Phase 4:** email and Teams notifications through Microsoft Graph, shared IT mailbox to tickets, SLA reminders (needs approval). In-app notifications already work.
- **Phases 5–7:** assets screens and read-only directory sync, reports, knowledge base (placeholders in the app).
- **Phase 8:** pilot on company infrastructure (needs approval).
- Merging the development branches into `main`, when you approve.

Related: [Phase 3 report](phase-3-report.md), [Phase 1 report](phase-1-report.md), [Test results](test-results.md)
