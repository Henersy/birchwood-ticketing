---
title: Audit of version 1
date: 2026-12-11
tags: [audit, v1]
---

# Audit of version 1

Version 1 (preserved on the Git branch `backup/v1.0-localstorage`) is a static web page published on GitHub Pages: `index.html` (employee portal), `it.html` (IT Desk with a Team & Roles tab), `common.js`, `portal.js`, `desk.js`, `styles.css`.

## What works and is kept

- Birchwood branding: logo, red/tan/cream palette, ticket numbers `BW-…`.
- Separate employee and IT portals.
- Ticket submission, assignment to a person, status changes, public replies, an activity history that records who changed what.
- Requester replying to a "Waiting on Requester" ticket moves it back to Open.
- Role management guards: there must be one Admin, and removing someone's IT role unassigns their tickets.

## Limitations

| # | Limitation | Impact |
|---|---|---|
| 1 | All data lives in the browser's `localStorage` | Each computer has its own tickets and people; nothing is shared; clearing the browser loses everything |
| 2 | No authentication: "pick your name" | Anyone can act as anyone, including an Admin |
| 3 | First person to sign up becomes Admin | Whoever opens the page first controls it |
| 4 | Roles enforced only in the page | Any user can change data with browser developer tools |
| 5 | No server-side validation | Nothing protects data integrity |
| 6 | Activity history is editable data | Not a trustworthy audit trail |
| 7 | Last write wins between tabs | Concurrent changes are silently lost |
| 8 | Admins can permanently delete tickets | History can disappear |
| 9 | No attachments, notifications, SLA, priorities P1–P4, assets, reporting, knowledge base, pagination | Not usable as a production help desk |
| 10 | Hosted in a public repository and site | Must only ever contain fictional data |

## Conclusion

The interface and workflow are worth keeping; the storage, identity and permission model must be replaced by a central server. See [Architecture overview](../architecture/architecture-overview.md) and [Roadmap](roadmap.md).

Related: [Decisions](../architecture/decisions.md)
