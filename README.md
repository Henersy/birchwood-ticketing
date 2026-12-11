# Birchwood Foods IT Help Desk

> [!NOTE]
> **Version 2 is in progress.** A central backend (ASP.NET Core 10, SQL Server, Microsoft Entra ID sign-in, server-side permissions, audit trail) lives in [`server/`](server/), with documentation in [`docs/`](docs/README.md). Start with the [Phase 1 report](docs/status/phase-1-report.md).
> The pages described below are **version 1**: a browser-only demo that uses fictional data only. Never enter real company information into the public demo site.

A lightweight IT ticketing system with two pages:

| Page | Who it's for | What they can do |
|---|---|---|
| `index.html`: **Submit a Ticket** | Everyone | Submit a ticket, follow their own tickets, reply to IT |
| `it.html`: **IT Desk** | IT Staff and Admins | See every ticket, assign tickets to a person, change status/priority, reply |
| `it.html` → **Team & Roles** tab | Admins | Add people, set each person's role, remove people |

Live site: https://henersy.github.io/birchwood-ticketing/ (IT Desk: `/it.html`)

## Roles

- **Requester**: can submit tickets and see only their own.
- **IT Staff**: can see and update all tickets, and can be assigned tickets.
- **Admin**: everything IT Staff can do, plus manage people and roles.

The **first person to sign up becomes the Admin**. After that, new people who sign up are Requesters, and an Admin can promote them on the Team & Roles tab. There must always be at least one Admin. If someone stops being IT staff, their open tickets go back to **Unassigned**.

## Working the queue

- The IT Desk opens on **Assigned to me**. The **Unassigned** card shows tickets that still need an owner.
- Assign a ticket straight from the **Assigned to** dropdown in the table, or open it and use **Assign to me**.
- Set a ticket to **Waiting on Requester** when you need something from them. When they reply, it goes back to **Open** automatically.
- Every change is logged with who made it.

## Customizing

Edit the `CONFIG` block at the top of `common.js` to change categories, locations, priorities, statuses and the ticket number prefix.

## Data storage (important)

This version saves everything (tickets, people and roles) in the **browser's local storage**:

- Each computer/browser has its own separate set of tickets and people. Tickets submitted on one PC **do not show up** on another PC.
- Sign-in is "pick your name"; there are no passwords. Roles organize the screens but are **not security**: anyone using the browser could change the data.

That makes it fine for a demo or a single shared PC. For real company-wide use it needs a server and database (for example on an internal Birchwood server), with real logins. All data access goes through `Store.load()` / `Store.save()` in `common.js`, so that is the part to replace.

Admins can use **Backup all data** / **Restore backup** on the IT Desk to save or move everything.

## Files

- `index.html` + `portal.js`: Submit a Ticket page
- `it.html` + `desk.js`: IT Desk and Team & Roles
- `common.js`: shared data, roles, sign-in and the ticket detail panel
- `styles.css`, `assets/logo.png`
